#!/usr/bin/env python3
"""Extract every establishment row from the official Éduscol specialties PDF."""
import argparse
import csv
import pathlib
import re
import urllib.request

import pdfplumber

SOURCE = "https://eduscol.education.gouv.fr/sites/default/files/document/men-efe-enseignements-specialite-voie-generale-efe-homologues-annee2026-2027-127508.pdf"
FIELDS = "source_key uai name country city campus status accreditation levels school_year source".split()


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("output", type=pathlib.Path)
    p.add_argument("--pdf", type=pathlib.Path, help="copie locale du PDF")
    args = p.parse_args()
    if args.pdf:
        pdf = pdfplumber.open(args.pdf)
    else:
        import io
        with urllib.request.urlopen(SOURCE, timeout=30) as response:
            pdf = pdfplumber.open(io.BytesIO(response.read()))
    rows, keys = [], set()
    with pdf:
        for number, page in enumerate(pdf.pages, 1):
            tables = page.extract_tables()
            if len(tables) != 1 or tables[0][0][:2] != ["MAGE", "UAI"]:
                p.error(f"Structure inattendue à la page {number}.")
            for cells in tables[0][1:]:
                mage, uai, name, country, city = (" ".join((v or "").split()) for v in cells[:5])
                if not any((mage,uai,name,country,city)):
                    continue
                if not all((name,country,city)) or not (mage or uai):
                    p.error(f"Ligne incomplète à la page {number} : {cells[:5]!r}")
                if country in {"Émirats arabes unis", "Emirats arabes unis"}:
                    country = "Émirats arabes unis"
                if country == "Etats-Unis":
                    country = "États-Unis"
                code = re.sub(r"\s+", "", mage or uai).upper()
                key = f"eduscol:{code}"
                if key in keys:
                    key += ":" + city.casefold() + ":" + name.casefold()
                if key in keys:
                    p.error(f"Implantation en double : {key}")
                keys.add(key)
                rows.append(dict(source_key=key,uai=uai,name=name,country=country,city=city,campus="",status="unknown",
                                 accreditation="Spécialités de la voie générale homologuées",levels="Cycle terminal — voie générale (spécialités)",
                                 school_year="2026–2027",source=SOURCE))
        print(f"{len(pdf.pages)} pages, {len(rows)} lignes, {len({r['country'] for r in rows})} pays ou territoires.")
    with args.output.open("w",encoding="utf-8",newline="") as file:
        writer=csv.DictWriter(file,fieldnames=FIELDS)
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    main()
