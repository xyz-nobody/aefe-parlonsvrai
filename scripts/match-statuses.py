#!/usr/bin/env python3
"""Join the management lists to homologation using exact normalized names and locations."""
import argparse
import csv
import json
import pathlib
import re
import unicodedata

SOURCE = "https://www.legifrance.gouv.fr/jorf/id/JORFTEXT000054618831"


def norm(value):
    value = unicodedata.normalize("NFKD", value.casefold())
    return re.sub("[^a-z0-9]", "", value)


def country(value):
    key = norm(value)
    return {"republiquedubenin":"benin","republiquecentrafricaine":"centrafrique",
            "republiqueislamiqueiran":"iran","republiqueducameroun":"cameroun"}.get(key,key)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("accreditations", type=pathlib.Path)
    parser.add_argument("statuses", type=pathlib.Path)
    parser.add_argument("output", type=pathlib.Path)
    parser.add_argument("--report", type=pathlib.Path)
    a = parser.parse_args()
    with a.accreditations.open(encoding="utf-8",newline="") as file:
        reader = csv.DictReader(file)
        rows = list(reader)
        fields = list(reader.fieldnames) + ["status_source","aliases"]
    with a.statuses.open(encoding="utf-8",newline="") as file:
        statuses = list(csv.DictReader(file))
    directory = {}
    for r in rows:
        key = (country(r["country"]), norm(r["city"]), norm(r["name"]))
        directory.setdefault(key, []).append(r)
    candidates, unmatched = {}, []
    for s in statuses:
        matches = {}
        for name in [s["name"],s["alias"]]:
            key = (country(s["country"]),norm(s["city"]),norm(name))
            for r in directory.get(key, []):
                matches[r["source_key"]] = r
        if len(matches) == 1:
            k = next(iter(matches))
            candidates.setdefault(k,[]).append(s)
        else:
            unmatched.append(s)
    for r in rows:
        matches = candidates.get(r["source_key"], [])
        if len(matches) != 1:
            unmatched.extend(matches)
            continue
        s = matches[0]
        r.update(status=s["status"],status_source=SOURCE,aliases=s["alias"])
    counts = {status:sum(r["status"]==status and r["active"]=="1" for r in rows) for status in ["direct","convention","unknown"]}
    report = {"annexes_rows":len(statuses),"active_coverage":counts,"unmatched":unmatched}
    print(json.dumps({k:v for k,v in report.items() if k!="unmatched"} | {"unmatched":len(unmatched)},ensure_ascii=False))
    if a.report:
        a.report.write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    with a.output.open("w",encoding="utf-8",newline="") as file:
        writer=csv.DictWriter(file,fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    main()
