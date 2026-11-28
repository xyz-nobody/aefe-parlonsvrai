#!/usr/bin/env python3
"""Rapproche les APE sourcées avec l’annuaire et prépare leur import D1."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit
import uuid

ROOT = Path(__file__).resolve().parent.parent
COLUMNS = ("school_source_key", "association_key", "name", "kind", "source", "note")
NAMESPACE = uuid.UUID("45e6f342-8eda-4cc5-8e18-f37feca78a2f")


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def inventory(directory, sources):
    schools = {}
    for row in read_csv(directory):
        if row["country"] == "Maroc" and row["active"] == "1":
            key = row["source_key"]
            if not key or key in schools:
                raise ValueError(f"Clé établissement absente ou répétée : {key!r}")
            schools[key] = {field: row[field] for field in ("source_key", "uai", "name", "city")}
    if not schools:
        raise ValueError("Aucun établissement actif du Maroc dans l’annuaire.")

    rows, errors, associations, pairs = [], [], {}, set()
    for line, raw in enumerate(read_csv(sources), 2):
        row = {column: (raw.get(column) or "").strip() for column in COLUMNS}
        school, key, name, kind, source, _ = row.values()
        url = urlsplit(source)
        pair = (key, school)
        if (
            school not in schools or not re.fullmatch(r"ma-[a-z0-9-]+", key)
            or not 0 < len(name) <= 200 or kind not in {"association", "liste"}
            or url.scheme != "https" or not url.hostname or url.username
            or pair in pairs or associations.get(key, (name, kind)) != (name, kind)
        ):
            errors.append(line)
            continue
        associations[key] = (name, kind)
        pairs.add(pair)
        rows.append(row)

    covered = {row["school_source_key"] for row in rows}
    report = {
        "establishments_in_directory": len(schools),
        "establishments_with_sources": len(covered),
        "proposed_links": len(rows),
        "distinct_groups": len(associations),
        "rejected_csv_lines": errors,
        "sources": [{**row, "school": schools[row["school_source_key"]]} for row in rows],
        "without_source": [school for key, school in schools.items() if key not in covered],
    }
    return rows, report


def sql(value):
    return "'" + str(value).replace("'", "''") + "'"


def import_sql(rows, report):
    statements = []
    for row in rows:
        school = sql(row["school_source_key"])
        name = sql(row["name"])
        identifier = sql(uuid.uuid5(NAMESPACE, row["association_key"]))
        school_scope = f"source_key={school} AND country='Maroc' AND active=1"
        # Reuse an unambiguous exact name, and prefer the stable ID on reimport.
        candidates = f"name={name} COLLATE NOCASE"
        association = (
            f"COALESCE((SELECT id FROM parent_associations WHERE id={identifier}),"
            f"(SELECT MIN(id) FROM parent_associations WHERE {candidates} HAVING COUNT(*)=1))"
        )
        statements.append(
            f"INSERT INTO parent_associations(id,name,active) SELECT {identifier},{name},1 "
            f"WHERE EXISTS(SELECT 1 FROM schools WHERE {school_scope}) "
            f"AND NOT EXISTS(SELECT 1 FROM parent_associations WHERE id={identifier} OR {candidates}) "
            "ON CONFLICT(id) DO NOTHING;"
        )
        statements.append(
            f"INSERT INTO association_schools(association_id,school_id,active) "
            f"SELECT {association},id,0 FROM schools WHERE {school_scope} AND {association} IS NOT NULL "
            "ON CONFLICT(association_id,school_id) DO NOTHING;"
        )
    fingerprint = hashlib.sha256(json.dumps(report, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    statements.append(
        f"INSERT INTO imports(id,source,report) VALUES({sql('ape-ma-'+fingerprint)},"
        f"'Recensement APE Maroc : rattachements proposés',{sql(json.dumps(report, ensure_ascii=False))}) "
        "ON CONFLICT(id) DO NOTHING;"
    )
    return "\n".join(statements) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, default=ROOT / "data/annuaire-2026-2027.csv")
    parser.add_argument("--sources", type=Path, default=ROOT / "data/associations-maroc.csv")
    parser.add_argument("--sql", type=Path, help="générer un fichier SQL de préremplissage")
    args = parser.parse_args()
    try:
        rows, report = inventory(args.directory, args.sources)
    except (OSError, KeyError, ValueError) as error:
        sys.exit(f"Recensement impossible : {error}")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if report["rejected_csv_lines"] or not rows:
        sys.exit("Corrigez le CSV avant de préparer l’import.")
    if args.sql:
        args.sql.write_text(import_sql(rows, report), encoding="utf-8")


if __name__ == "__main__":
    main()
