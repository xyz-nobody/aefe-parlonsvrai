#!/usr/bin/env python3
"""Initialiser le premier administrateur du Worker de production."""
import argparse
import base64
import getpass
import json
import os
from pathlib import Path
import re
import secrets
import sys
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

ORIGIN = "https://aefe-parlonsvrai.org"
FIELDS = ("ADMIN_USERNAME", "ADMIN_PASSWORD", "ADMIN_TOTP_SECRET")


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def read_fields(path):
    return dict(line.split("=", 1) for line in path.read_text(encoding="utf-8").splitlines() if "=" in line)


def credentials(path, requested_username=None):
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        if path.is_symlink() or not path.is_file() or path.stat().st_mode & 0o077:
            raise ValueError("Le fichier admin doit être un fichier privé (permissions 600).")
    else:
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            values = (requested_username or "admin", secrets.token_urlsafe(32), base64.b32encode(secrets.token_bytes(20)).decode())
            for key, value in zip(FIELDS, values):
                file.write(f"{key}={value}\n")
    fields = read_fields(path)
    username, password, totp = (fields.get(key, "") for key in FIELDS)
    if not 1 <= len(username) <= 80 or not 15 <= len(password) <= 200 or not re.fullmatch(r"[A-Z2-7]{32,80}", totp):
        raise ValueError("Le fichier admin ne contient pas des identifiants valides.")
    if requested_username and username.lower() != requested_username:
        raise ValueError("Le fichier contient un autre identifiant. Choisissez un nouveau fichier avec --output.")
    return username, password, totp


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--username", help="identifiant du premier administrateur")
    parser.add_argument("--worker-secrets", type=Path, help="sauvegarde contenant BOOTSTRAP_TOKEN")
    parser.add_argument("--output", type=Path, default=Path("/tmp/admin-secrets.txt"), help="fichier privé des identifiants admin")
    args = parser.parse_args()
    requested_username = args.username.strip().lower() if args.username is not None else None
    if requested_username is not None and (not 1 <= len(requested_username) <= 80 or not requested_username.isprintable()):
        parser.error("--username doit contenir de 1 à 80 caractères imprimables.")

    try:
        token = (read_fields(args.worker_secrets).get("BOOTSTRAP_TOKEN", "") if args.worker_secrets else
                 getpass.getpass("BOOTSTRAP_TOKEN de production : ")).strip()
        if not 32 <= len(token) <= 300:
            raise ValueError("BOOTSTRAP_TOKEN est manquant ou invalide.")
        username, password, totp = credentials(args.output, requested_username)
        print(f"Identifiants admin disponibles dans {args.output}.")
        print("Ajoutez ADMIN_TOTP_SECRET à votre application TOTP (SHA-1, 6 chiffres, 30 secondes).")
        code = input("Code TOTP actuel : ").strip()
        if not re.fullmatch(r"[0-9]{6}", code):
            raise ValueError("Saisissez un code TOTP de six chiffres.")
        request = Request(
            ORIGIN + "/api/bootstrap",
            data=json.dumps(dict(key=token, username=username, password=password, totp=totp, code=code)).encode(),
            headers={
                "Origin": ORIGIN,
                "Content-Type": "application/json",
                "User-Agent": "aefe-admin-bootstrap/1.0",
            },
            method="POST",
        )
        with build_opener(NoRedirect()).open(request, timeout=30) as response:
            if response.status != 201 or json.load(response).get("ok") is not True:
                raise ValueError("Le Worker n’a pas confirmé la création du compte.")
    except HTTPError as error:
        if error.code == 503:
            body = error.read(8192).decode("utf-8", errors="replace")
            platform_code = re.search(r"\berror(?:\s+code)?\s*:?\s+(1102|1105)\b", body, re.IGNORECASE)
            ray = error.headers.get("CF-Ray", "")
            reference = f" Cloudflare {platform_code.group(1)}." if platform_code else ""
            if re.fullmatch(r"[a-zA-Z0-9-]{1,64}", ray):
                reference += f" Ray ID : {ray}."
            sys.exit(f"Initialisation indisponible (HTTP 503).{reference} Consultez les métriques du Worker.")
        if error.code == 403 and error.headers.get_content_type() != "application/json":
            sys.exit("Cloudflare a bloqué la requête (HTTP 403) avant la réponse JSON du Worker. Consultez les événements de sécurité.")
        messages = {
            403: "Vérifiez que le jeton correspond au BOOTSTRAP_TOKEN installé sur le Worker.",
            409: "Un compte administrateur existe déjà.",
            422: "Vérifiez la configuration TOTP et utilisez un nouveau code.",
            429: "Attendez quelques minutes avant de réessayer.",
        }
        sys.exit(f"Initialisation refusée (HTTP {error.code}). {messages.get(error.code, 'Consultez les métriques du Worker.')}")
    except (OSError, URLError, ValueError) as error:
        sys.exit(f"Initialisation impossible : {error}")
    print(f"Compte créé. Connectez-vous sur {ORIGIN}/connexion avec un nouveau code TOTP.")


if __name__ == "__main__":
    main()
