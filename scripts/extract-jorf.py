#!/usr/bin/env python3
"""Extract the 2026–2027 homologation annex from the public Journal officiel PDF."""
import argparse
import csv
import io
import pathlib
import re
import urllib.request

import pdfplumber

SOURCE = "https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000054341397"
PDF = "https://wordpress.reseau-greta-cfa-pdl.fr/wp-content/uploads/2026/09/etab-ens-francais-homologues-etranger_arrete-19-juin-2026.pdf"
FIELDS = "source_key uai name country city campus active status accreditation levels accreditation_note school_year source".split()
EXPECTED_ROWS = 640


def unwrap(value):
    # PDF lines wrap within narrow table cells, sometimes in the middle of a word.
    return " ".join(re.sub(r"(?<=\w)-\n(?=[a-zà-ÿ])", "", value or "").split())


def extract(pdf):
    if "MENC2615127A" not in pdf.pages[0].extract_text():
        raise ValueError("Le PDF ne contient pas l’arrêté attendu.")
    rows, seen = [], set()
    for number, page in enumerate(pdf.pages[1:], 2):
        tables = page.extract_tables()
        if len(tables) != 1 or len(tables[0][0]) != 7 or tables[0][0][0] != "Pays":
            raise ValueError(f"Structure inattendue à la page {number}.")
        for cells in tables[0][1:]:
            country, city, name, uai, levels, classes, note = map(unwrap, cells)
            if not all((country, city, name, levels)) or not re.fullmatch(r"\d{7}[A-Z]", uai):
                raise ValueError(f"Ligne à contrôler à la page {number} : {cells!r}")
            key = (uai, country, city, name)
            if key in seen:
                raise ValueError(f"Ligne dupliquée à la page {number} : {key!r}")
            seen.add(key)
            if country == "Etats-Unis":
                country = "États-Unis"
            if country == "Emirats arabes unis":
                country = "Émirats arabes unis"
            closed = not classes and "fermé" in note.lower()
            if not classes and not closed:
                raise ValueError(f"Classes manquantes à la page {number} : {cells!r}")
            accreditation = "Établissement fermé" if closed else "Homologation sous réserve" if "sous réserve" in note.lower() else "Homologation selon classes indiquées"
            rows.append(dict(source_key=f"jorf:{uai}",uai=uai,name=name,country=country,city=city,campus="",active="0" if closed else "1",status="unknown",
                             accreditation=accreditation,levels=levels+" · "+classes,accreditation_note="" if note=="-" else note,
                             school_year="2026–2027",source=SOURCE))
    if len(rows) != EXPECTED_ROWS:
        raise ValueError(f"{len(rows)} lignes extraites sur {EXPECTED_ROWS} attendues.")
    duplicated = {r["uai"] for r in rows if sum(s["uai"]==r["uai"] for s in rows)>1}
    for row in rows:
        if row["uai"] in duplicated:
            row["source_key"] += ":"+row["city"].casefold()+":"+row["name"].casefold()
    return rows


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("output", type=pathlib.Path)
    p.add_argument("--pdf", type=pathlib.Path, help="copie locale du Journal officiel")
    args = p.parse_args()
    if args.pdf:
        pdf = pdfplumber.open(args.pdf)
    else:
        with urllib.request.urlopen(PDF, timeout=30) as response:
            pdf = pdfplumber.open(io.BytesIO(response.read()))
    with pdf:
        rows = extract(pdf)
        print(f"{len(pdf.pages)-1} pages d’annexe, {len(rows)} lignes, {len({r['country'] for r in rows})} pays ou territoires.")
    with args.output.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    main()
