#!/usr/bin/env python3
"""Generate an idempotent D1 seed from reviewed country legal references."""
import argparse
import csv
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit


FIELDS = ("id", "country", "title", "scope", "source_url", "source_label", "parliament_url", "verified_on")
PARLIAMENT_HOSTS = {"www.assemblee-nationale.fr", "www.senat.fr", "assemblee-nationale.fr", "senat.fr"}


def validate_url(value, hosts=None):
    link = urlsplit(value)
    if link.scheme != "https" or not link.hostname or link.username or (hosts and link.hostname not in hosts):
        raise ValueError(f"Lien de référence invalide : {value}")


def generate(rows, countries):
    fields = ",".join(FIELDS)
    changes = ",".join(f"{name}=excluded.{name}" for name in FIELDS[1:])
    keys, statements = set(), []
    for row in rows:
        if any(not row.get(name) for name in FIELDS if name != "parliament_url"):
            raise ValueError("Une référence obligatoire est manquante.")
        if row["country"] not in countries or row["id"] in keys:
            raise ValueError(f"Pays absent de l’annuaire ou identifiant dupliqué : {row['id']}")
        keys.add(row["id"])
        validate_url(row["source_url"])
        if row["parliament_url"]:
            validate_url(row["parliament_url"], PARLIAMENT_HOSTS)
        date.fromisoformat(row["verified_on"])
        values = ",".join("'" + row[name].replace("'", "''") + "'" if row[name] else "NULL" for name in FIELDS)
        statements.append(f"INSERT INTO directory_legal_references({fields}) VALUES({values}) ON CONFLICT(id) DO UPDATE SET {changes};")
    if not statements:
        raise ValueError("Le CSV ne contient aucune référence.")
    return "\n".join(statements) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path)
    parser.add_argument("--directory", type=Path, default=Path("data/annuaire-2026-2027.csv"))
    parser.add_argument("--sql", type=Path, required=True)
    args = parser.parse_args()
    with args.directory.open(encoding="utf-8", newline="") as file:
        countries = {row["country"] for row in csv.DictReader(file)}
    with args.csv.open(encoding="utf-8", newline="") as file:
        sql = generate(csv.DictReader(file), countries)
    args.sql.write_text(sql, encoding="utf-8")


if __name__ == "__main__":
    main()
