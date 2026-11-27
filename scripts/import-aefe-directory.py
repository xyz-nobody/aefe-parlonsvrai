#!/usr/bin/env python3
"""Read the AEFE public directory and reconcile management statuses with the JORF."""
import argparse
import csv
import html
import http.cookiejar
import json
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPCookieProcessor, Request, build_opener

DIRECTORY = "https://aefe.gouv.fr/fr/etablissements"
STATUSES = {"gestiondirecte": "direct", "conventionne": "convention",
            "conventionnee": "convention", "partenaire": "partner", "autre": "unknown"}
HOSTS = {"aefe.gouv.fr", "www.aefe.gouv.fr"}
TOKEN = re.compile(
    r'<h2\b[^>]*class="[^"]*\bview-etablissement__country-group__title\b[^"]*"[^>]*>(.*?)</h2>'
    r'|<article\b[^>]*class="card-etablissement\s[^"]*"[^>]*>(.*?)</article>', re.DOTALL
)


def norm(value):
    return re.sub("[^a-z0-9]", "", unicodedata.normalize("NFKD", value.casefold()))


def country(value):
    key = norm(value)
    return {
        "republiquedubenin": "benin", "republiquecentrafricaine": "centrafrique",
        "republiqueislamiqueiran": "iran", "mauricerepubliquede": "maurice",
        "congorepubliquedu": "congo", "republiqueducongo": "congo",
        "republiquedemocratiqueducongo": "congordc", "congorepubliquedemocratiquedu": "congordc",
        "tchequie": "republiquetcheque", "royaumeunigrandebretagneetirlandedunord": "royaumeuni",
    }.get(key, key)


def plain(value):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", "", value)).split())


def following(document):
    for tag in re.findall(r"<a\b[^>]+>", document):
        if re.search(r'\brel="next"', tag):
            href = re.search(r'\bhref="([^"]+)"', tag)
            if href:
                return html.unescape(href[1])
    return None


def extract(document, page_url):
    rows, place = [], None
    for match in TOKEN.finditer(document):
        heading, card = match.groups()
        if heading is not None:
            place = plain(heading)
            continue
        values = [plain(v) for v in re.findall(
            r'<p class="card-etablissement__value fr-text--heavy">(.*?)</p>', card, re.DOTALL
        )]
        label = re.search(r'<p class="text-align-center">(.*?)</p>', card, re.DOTALL)
        link = re.search(r'<a\s+href="([^"]+)"', card)
        if not place or len(values) != 2 or not all(values) or not link:
            raise ValueError(f"Fiche AEFE mal formée sur {page_url}.")
        status = plain(label[1]) if label else ""
        if status and norm(status) not in STATUSES:
            raise ValueError(f"Statut AEFE inattendu sur {page_url} : {status}")
        source = urljoin(page_url, html.unescape(link[1]))
        if urlsplit(source).hostname not in HOSTS or not urlsplit(source).path.startswith("/fr/etablissements/"):
            raise ValueError(f"Lien établissement inattendu : {source}")
        rows.append(dict(country=place, city=values[1], name=values[0],
                         status=STATUSES.get(norm(status), "unknown"), source=source))
    if not rows:
        raise ValueError(f"Aucune fiche extraite de {page_url}. Vérifiez l’accès et le format de l’annuaire.")
    return rows


def download(url, opener):
    for _ in range(6):
        with opener.open(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=45) as response:
            document = response.read().decode("utf-8")
        redirect = re.search(r"""window\.location\.href\s*=\s*['"]([^'"]+)['"]""", document)
        if not redirect:
            return document
        url = urljoin(url, html.unescape(redirect[1]))
        if urlsplit(url).hostname not in HOSTS or urlsplit(url).scheme != "https":
            raise ValueError("Redirection hors du site de l’AEFE.")
    raise ValueError("La navigation de l’AEFE n’a pas fourni la liste.")


def collect(local=None):
    opener = build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))
    url, visited, rows = DIRECTORY, set(), {}
    while url:
        if url in visited or len(visited) >= 100 or urlsplit(url).hostname not in HOSTS:
            raise ValueError(f"Pagination inattendue : {url}")
        visited.add(url)
        document = local.read_text(encoding="utf-8") if local else download(url, opener)
        for row in extract(document, url):
            key = row["source"]
            if key in rows and rows[key] != row:
                raise ValueError(f"Fiche AEFE contradictoire : {key}")
            rows[key] = row
        next_url = following(document)
        if local and next_url:
            raise ValueError("Le fichier HTML fourni ne couvre qu’une page de la liste.")
        url = urljoin(url, next_url) if next_url else None
    return list(rows.values()), len(visited)


def reconcile(jorf, aefe, reviewed, additions):
    by_site, by_name = defaultdict(list), defaultdict(list)
    for row in aefe:
        key = (country(row["country"]), norm(row["name"]))
        by_site[(*key, norm(row["city"]))].append(row)
        by_name[key].append(row)

    proposals = defaultdict(list)
    for row in jorf:
        if row["active"] != "1":
            continue
        for name in [row["name"], row.get("aliases", "")]:
            if not name:
                continue
            key = (country(row["country"]), norm(name))
            proposals[row["source_key"]].extend(by_site[(*key, norm(row["city"]))])
        if not proposals[row["source_key"]]:
            candidates = by_name[(country(row["country"]), norm(row["name"]))]
            # Accept dropped punctuation and an AEFE/official locality qualifier.
            city = norm(row["city"])
            proposals[row["source_key"]].extend(c for c in candidates
                if len(city) >= 5 and len(norm(c["city"])) >= 5
                and (city in norm(c["city"]) or norm(c["city"]) in city))

    matches = {key: next(iter(unique.values())) for key, candidates in proposals.items()
               if len(unique := {r["source"]: r for r in candidates}) == 1}
    by_source = {row["source"]:row for row in aefe}
    jorf_keys = {row["source_key"] for row in jorf if row["active"] == "1"}
    for key, source in reviewed.items():
        if key not in jorf_keys or source not in by_source:
            raise ValueError(f"Rapprochement à revoir : {key} → {source}")
        matches[key] = by_source[source]
    counts = Counter(r["source"] for r in matches.values())
    conflicts, matched, updated = [], set(), 0
    for row in jorf:
        found = matches.get(row["source_key"])
        if not found or counts[found["source"]] != 1:
            continue
        matched.add(found["source"])
        if found["status"] == "unknown":
            continue
        if row["status"] not in {"unknown", found["status"]}:
            conflicts.append({"source_key": row["source_key"], "jorf_status": row["status"], "aefe": found})
            continue
        if row["status"] == "unknown":
            updated += 1
        row.update(status=found["status"],status_source=found["source"])
        if row["country"] == ".":
            row["country"] = found["country"]
    added = []
    for source in additions:
        if source not in by_source or source in matched:
            raise ValueError(f"Ajout AEFE à revoir : {source}")
        found = by_source[source]
        row = dict.fromkeys(jorf[0], "")
        row.update(source_key="aefe:"+urlsplit(source).path.rsplit("/", 1)[1],
                   active="1", name=found["name"], country=found["country"],
                   city=found["city"], source=source, status=found["status"], status_source=source,
                   accreditation_note="Fiche présente dans l’annuaire AEFE. Homologation 2026–2027 à rapprocher.")
        jorf.append(row)
        added.append(source)

    return {"matched":len(matched), "updated":updated, "added":added, "conflicts":conflicts,
            "unmatched_aefe":[r for r in aefe if r["source"] not in matched and r["source"] not in added]}


def write_csv(path, rows):
    with path.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--html", type=Path, help="copie locale d’une liste AEFE sur une seule page")
    p.add_argument("--aefe-csv", type=Path, help="instantané AEFE local pour rejouer le rapprochement")
    p.add_argument("--snapshot", type=Path, required=True)
    p.add_argument("--reviewed", type=Path, help="correspondances source_key / aefe_source vérifiées")
    p.add_argument("--jorf", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--report", type=Path, required=True)
    a = p.parse_args()
    if a.aefe_csv:
        with a.aefe_csv.open(encoding="utf-8", newline="") as file:
            aefe, pages = list(csv.DictReader(file)), None
    else:
        aefe, pages = collect(a.html)
    with a.jorf.open(encoding="utf-8", newline="") as file:
        jorf = list(csv.DictReader(file))
    reviewed, additions = {}, []
    if a.reviewed:
        with a.reviewed.open(encoding="utf-8", newline="") as file:
            for row in csv.DictReader(file):
                key, source = row["source_key"], row["aefe_source"]
                if not key:
                    additions.append(source)
                elif key in reviewed:
                    raise ValueError(f"Clé de rapprochement répétée : {key}")
                else:
                    reviewed[key] = source
    report = reconcile(jorf, aefe, reviewed, additions)
    report.update(source=DIRECTORY, date=date.today().isoformat(), pages=pages,
                  aefe_rows=len(aefe), aefe_countries=len({row["country"] for row in aefe}),
                  aefe_statuses=dict(Counter(row["status"] for row in aefe)),
                  directory_statuses=dict(Counter(row["status"] for row in jorf if row["active"] == "1")))
    write_csv(a.snapshot, sorted(aefe, key=lambda r: (norm(r["country"]),norm(r["city"]),norm(r["name"]))))
    write_csv(a.output, jorf)
    a.report.write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    print({**report, "unmatched_aefe":len(report["unmatched_aefe"]), "conflicts":len(report["conflicts"])})


if __name__ == "__main__":
    main()
