#!/usr/bin/env python3
"""Load one of the app's receipts CSV exports into a server, safely re-runnable.

  SPARKKIT_RECEIPTS_URL=... SPARKKIT_RECEIPTS_TOKEN=... \\
    python3 scripts/import-export-csv.py export.csv [--apply]

Unlike POST /receipts/import-csv, which gives every row a new id and so
duplicates everything on a second run, ids here come from the row's own
content, and a receipt already on the server is left untouched.
"""
import csv
import json
import os
import sys
import urllib.request
import uuid

FIELDS = ["date", "merchant", "category", "total", "gst", "currency", "payment_method", "items", "notes"]
BASE = os.environ.get("SPARKKIT_RECEIPTS_URL", "http://127.0.0.1:8787").rstrip("/")


def call(path, payload=None):
    req = urllib.request.Request(
        BASE + path, data=None if payload is None else json.dumps(payload).encode(),
        headers={"authorization": "Bearer " + os.environ["SPARKKIT_RECEIPTS_TOKEN"],
                 "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as res:
        return json.load(res)


def main():
    path, apply = sys.argv[1], "--apply" in sys.argv[2:]
    with open(path, encoding="utf-8-sig", newline="") as fh:
        rows = list(csv.DictReader(fh))
    have = {r["id"] for r in call("/receipts")["receipts"]}
    seen, added, skipped = {}, 0, 0
    for row in rows:
        record = {k: row.get(k) or "" for k in FIELDS}
        key = json.dumps([record[k] for k in FIELDS])
        seen[key] = seen.get(key, 0) + 1   # two identical dockets stay two
        record["id"] = str(uuid.uuid5(uuid.NAMESPACE_URL, f"receiptwise-csv:{key}:{seen[key]}"))
        if record["id"] in have:
            skipped += 1
            continue
        if apply:
            call("/receipts/upsert", record)
        added += 1
    print(f"{len(rows)} rows: {added} {'added' if apply else 'to add (preview; use --apply)'}, {skipped} already there")


if __name__ == "__main__":
    main()
