#!/usr/bin/env python3
"""Prepare reviewed CSV rows for D1. Default mode is a preview."""
import argparse
import csv
import hashlib
import json
import pathlib
import re
import sys
import unicodedata
import uuid
from urllib.parse import urlsplit

COLUMNS = "source_key uai name country city campus status accreditation levels accreditation_note status_source aliases grouping_name website school_year source".split()
STATUSES = {"unknown", "direct", "convention", "partner"}
NAMESPACE = uuid.UUID("c4775811-c8b6-4d7a-aa96-e1587ee097f1")


def normalized(value):
    return " ".join(re.sub(r"[^\w]+", " ", unicodedata.normalize("NFKD", value.casefold()).encode("ascii", "ignore").decode()).split())


def valid_url(value):
    u = urlsplit(value)
    return u.scheme == "https" and bool(u.hostname) and not u.username


def parse(path):
    rows, rejected, conflicts = {}, [], []
    lines = 0
    with path.open(encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        for lines, raw in enumerate(reader, 1):
            row = {k: (raw.get(k) or "").strip() for k in COLUMNS}
            row["active"] = (raw.get("active") or "1").strip()
            if row["active"] not in {"0","1"} or not all(row[k] for k in ("name", "country", "city")) or not valid_url(row["source"]) or row["status"] not in STATUSES or any(row[k] and not valid_url(row[k]) for k in ("website","status_source")):
                rejected.append(lines + 1)
                continue
            if normalized(row["name"]).startswith(("institut regional de formation", "institut francais de formation")):
                rejected.append(lines + 1)
                continue
            row["source_key"] = row["source_key"] or ":".join(normalized(row[k]) for k in ("country", "city", "name", "campus"))
            key = row["source_key"]
            if key in rows:
                conflicts.append({"line": lines + 1, "key": key, "identical": rows[key] == row})
                continue
            rows[key] = row
    by_site = {}
    for key, row in rows.items():
        identity = tuple(normalized(row[k]) for k in ("country", "city", "name", "campus"))
        if identity in by_site:
            conflicts.append({"key":key,"also":by_site[identity],"identical":False})
        by_site[identity] = key
    return list(rows.values()), {"lines": lines, "accepted": len(rows), "active": sum(r["active"]=="1" for r in rows.values()), "countries": len({r["country"] for r in rows.values() if r["active"]=="1"}), "rejected": rejected, "conflicts": conflicts}


def sql(value):
    return "'" + str(value).replace("'", "''") + "'"


def prepare(rows, report, source, archive):
    rows_sql = []
    keys = []
    for row in rows:
        key = row["source_key"]
        keys.append(key)
        identifier = str(uuid.uuid5(NAMESPACE, key))
        values = ",".join([sql(identifier), *(sql(row[k]) for k in COLUMNS), "CURRENT_TIMESTAMP", row["active"]])
        names = ",".join(COLUMNS)
        updates = ",".join(f"{k}=excluded.{k}" for k in COLUMNS if k != "source_key")
        changed = " OR ".join(f"schools.{k} IS NOT excluded.{k}" for k in COLUMNS if k != "source_key")
        rows_sql.append(f"INSERT INTO schools(id,{names},imported_at,active) VALUES({values}) ON CONFLICT(source_key) DO UPDATE SET {updates},imported_at=CURRENT_TIMESTAMP,active=excluded.active WHERE schools.locked=0 AND (schools.active<>excluded.active OR {changed});")
    if archive and keys:
        rows_sql.append(f"UPDATE schools SET active=0 WHERE source={sql(source)} AND locked=0 AND source_key IS NOT NULL AND source_key NOT IN ({','.join(map(sql,keys))});")
    fingerprint = hashlib.sha256(json.dumps([source, rows], ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    rows_sql.append(f"INSERT OR IGNORE INTO imports(id,source,report) VALUES({sql(fingerprint)},{sql(source)},{sql(json.dumps(report,ensure_ascii=False))});")
    return "\n".join(rows_sql) + "\n"


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("csv", type=pathlib.Path)
    p.add_argument("--sql", type=pathlib.Path, help="écrire le SQL après validation du rapport")
    p.add_argument("--archive-missing", action="store_true", help="réservé à un instantané complet de la même source")
    a = p.parse_args()
    rows, report = parse(a.csv)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if a.sql:
        if not rows or report["rejected"] or any(not x["identical"] for x in report["conflicts"]):
            sys.exit("Corrigez les lignes rejetées ou en conflit avant l’import.")
        sources = {r["source"] for r in rows}
        if a.archive_missing and len(sources) != 1:
            sys.exit("Archivage possible uniquement pour une source complète et unique.")
        a.sql.write_text(prepare(rows, report, "; ".join(sorted(sources)), a.archive_missing), encoding="utf-8")

if __name__ == "__main__":
    main()
