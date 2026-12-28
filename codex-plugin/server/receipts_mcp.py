#!/usr/bin/env python3
"""MCP server over a sparkkit-receipts HTTP API.

Exposes the receipt and line-item tooling to a Codex agent. Stdlib only, like
the rest of the server side, and deliberately thin: every tool is one call to
an endpoint documented in receipts/SERVER_API.md, formatted for reading.

Guardrails, carried over from AGENTS.md and receipts/ITEMS.md:

  * No delete tool, of either a receipt or an item. Deleting a receipt needs
    the owner's explicit approval, one at a time, and there is no item-delete
    path at all — junk lines are excluded from totals instead.
  * No amount editing. Amounts stay exactly as extracted so the record still
    matches the docket. Categories, descriptions and the excluded flag are
    the only things an agent may change.
  * Nothing is spawned: no shell, no subprocess, no wrapper invoked by path.

Configuration, from the environment:

  SPARKKIT_RECEIPTS_URL     base URL of the API, e.g. http://127.0.0.1:8787
  SPARKKIT_RECEIPTS_TOKEN   bearer token (optional if the server has none)

Speaks JSON-RPC 2.0 over stdio, newline-delimited. Nothing but protocol
frames may ever be written to stdout; diagnostics go to stderr.
"""

import datetime
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

NAME = "sparkkit-receipts"
VERSION = "0.1.0"
PROTOCOL_VERSION = "2025-06-18"

BASE = (os.environ.get("SPARKKIT_RECEIPTS_URL") or "http://127.0.0.1:8787").rstrip("/")
TOKEN = os.environ.get("SPARKKIT_RECEIPTS_TOKEN", "")
TIMEOUT = float(os.environ.get("SPARKKIT_RECEIPTS_TIMEOUT", "20"))

CATEGORIES = [
    "Tools", "Materials", "Fuel", "Vehicle", "PPE & Workwear",
    "Food & Drink", "Training", "Office & Admin", "Home Building", "Other",
]

REVIEW_NOTE = "Review AI-extracted amounts before lodging."


# ---- HTTP ------------------------------------------------------------------

class ApiError(Exception):
    pass


def call(path: str, params: dict | None = None, payload: dict | None = None) -> dict:
    url = BASE + path
    if params:
        clean = {k: v for k, v in params.items() if v not in (None, "", False)}
        if clean:
            url += "?" + urllib.parse.urlencode(
                {k: ("1" if v is True else v) for k, v in clean.items()})
    body = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {}
    if TOKEN:
        headers["authorization"] = f"Bearer {TOKEN}"
    if body is not None:
        headers["content-type"] = "application/json"
    req = urllib.request.Request(url, data=body, headers=headers,
                                 method="POST" if body is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
            text = res.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")[:300]
        raise ApiError(f"{e.code} from {path}: {detail}") from None
    except urllib.error.URLError as e:
        raise ApiError(
            f"cannot reach the receipts server at {BASE} ({e.reason}). "
            "Check SPARKKIT_RECEIPTS_URL and that the server is running."
        ) from None
    return json.loads(text) if text else {}


# ---- formatting ------------------------------------------------------------

def money(amount, currency="AUD") -> str:
    if amount is None:
        return "no amount"
    return f"{currency} {amount:,.2f}"


def plural(n: int, word: str) -> str:
    return f"{n} {word}" if n == 1 else f"{n} {word}s"


def au_date(iso) -> str:
    if not iso or len(iso) != 10:
        return "no date"
    y, m, d = iso[:4], iso[5:7], iso[8:10]
    return f"{d}/{m}/{y}"


def receipt_line(r: dict) -> str:
    bits = [au_date(r.get("date")), r.get("merchant") or "unknown merchant",
            money(r.get("total"), r.get("currency") or "AUD"), r.get("category") or "Other"]
    line = " · ".join(bits)
    if r.get("notes"):
        line += f"\n    note: {r['notes']}"
    return f"{line}\n    {r['id']}"


def item_line(row: dict) -> str:
    cat = row["category"] or f"({row['effective_category']})"
    flag = " [ignored]" if row["excluded"] else ""
    return (f"{au_date(row.get('date'))} · {row.get('merchant') or 'unknown'} · "
            f"{money(row.get('amount'), row.get('currency') or 'AUD')} · {cat} · "
            f"{row['description']}{flag}\n    {row['ref']}")


def bucket_lines(buckets: dict, key: str) -> list[str]:
    rows = sorted(buckets.items(), key=lambda kv: -kv[1][key])
    return [f"  {name}: {money(b[key])} ({plural(b['count'], 'item' if key == 'amount' else 'receipt')})"
            for name, b in rows]


# ---- tools -----------------------------------------------------------------

def period_params(args: dict) -> dict:
    """month=YYYY-MM or fy=current, shared by most tools."""
    params = {}
    month = (args.get("month") or "").strip()
    if month:
        params["from"] = f"{month}-01"
        # The API compares ISO date strings, so an inclusive upper bound of
        # "YYYY-MM-32" would be wrong only for a date that cannot exist.
        params["to"] = f"{month}-31"
    if args.get("financial_year_to_date"):
        params["fy"] = "current"
    return params


def tool_receipts_list(args: dict) -> str:
    params = period_params(args)
    params.update({"q": args.get("query"), "category": args.get("category")})
    records = call("/receipts", params)["receipts"]
    merchant = (args.get("merchant") or "").strip().lower()
    if merchant:
        records = [r for r in records if merchant in (r.get("merchant") or "").lower()]
    limit = int(args.get("limit") or 25)
    shown = records[:limit]
    total = sum(r["total"] for r in records if isinstance(r.get("total"), (int, float)))
    head = f"{plural(len(records), 'receipt')} · {money(total)}"
    if len(shown) < len(records):
        head += f" (showing the {len(shown)} most recent)"
    return "\n".join([head, ""] + [receipt_line(r) for r in shown]) if shown else head


def tool_receipt_add(args: dict) -> str:
    """File one new receipt. Never takes an id, so it can't overwrite one."""
    merchant = (args.get("merchant") or "").strip()
    if not merchant:
        raise ApiError("merchant cannot be empty")
    date = args.get("date") or None
    if date:
        try:
            datetime.date.fromisoformat(date)
        except (TypeError, ValueError):
            raise ApiError(f"date must be a real YYYY-MM-DD date, not {date!r}") from None
    for field in ("total", "gst"):
        value = args.get(field)
        if value is not None and (isinstance(value, bool) or not isinstance(value, (int, float))):
            raise ApiError(f"{field} must be a number, or left out if unreadable")
    total = args.get("total")
    if not args.get("allow_duplicate"):
        same_day = call("/receipts", {"from": date, "to": date} if date else None)["receipts"]
        for r in same_day:
            if (r.get("date") == date and r.get("total") == total
                    and (r.get("merchant") or "").strip().lower() == merchant.lower()):
                raise ApiError("nothing saved, this looks like one already filed:\n" + receipt_line(r)
                               + "\nIf it really is a second docket, call again with allow_duplicate=true.")
    saved = call("/receipts/upsert", payload={
        "merchant": merchant, "date": date, "total": total, "gst": args.get("gst"),
        "currency": args.get("currency") or "AUD",
        "category": check_category(args.get("category") or "Other"),
        "payment_method": args.get("payment_method"),
        "items": args.get("items") or [], "notes": args.get("notes"),
    })["receipt"]
    return f"Saved: {receipt_line(saved)}\n    {plural(len(saved['items']), 'line item')}\n\n{REVIEW_NOTE}"


def tool_receipts_summary(args: dict) -> str:
    data = call("/receipts/summary", period_params(args))
    t = data["total"]
    out = [f"{plural(t['count'], 'receipt')} · {money(t['total'])} · GST {money(t['gst'])}",
           "", "By category:", *bucket_lines(data["by_category"], "total"),
           "", "By month:", *bucket_lines(data["by_month"], "total"),
           "", REVIEW_NOTE]
    return "\n".join(out)


def tool_items_list(args: dict) -> str:
    params = period_params(args)
    params.update({
        "q": args.get("query"),
        "category": args.get("category"),
        "merchant": args.get("merchant"),
        "uncategorised": bool(args.get("uncategorised")),
        "missing_amount": bool(args.get("missing_amount")),
        "excluded": bool(args.get("only_ignored")),
        "include_excluded": bool(args.get("include_ignored") or args.get("only_ignored")),
    })
    rows = call("/receipts/items", params)["items"]
    limit = int(args.get("limit") or 40)
    shown = rows[:limit]
    counted = [r for r in rows if not r["excluded"]]
    total = sum(r["amount"] or 0 for r in counted)
    head = f"{plural(len(rows), 'item')} · {money(total)} counted"
    if len(shown) < len(rows):
        head += f" (showing {len(shown)})"
    return "\n".join([head, ""] + [item_line(r) for r in shown]) if shown else head


def tool_items_review(args: dict) -> str:
    params = period_params(args)
    params["include_excluded"] = True
    rows = call("/receipts/items", params)["items"]
    uncategorised = [r for r in rows if not r["excluded"] and r["category"] is None]
    no_amount = [r for r in rows if not r["excluded"] and r["amount"] is None]
    ignored = [r for r in rows if r["excluded"]]
    counted = sum(r["amount"] or 0 for r in rows if not r["excluded"])

    limit = int(args.get("limit") or 25)
    out = [f"{plural(len(rows), 'item')} · {money(counted)} counted · {len(ignored)} ignored"]
    if uncategorised:
        out += ["", f"No category of their own ({len(uncategorised)}) — these follow their receipt:"]
        out += [item_line(r) for r in uncategorised[:limit]]
    if no_amount:
        out += ["", f"No amount read ({len(no_amount)}) — check these against the docket:"]
        out += [item_line(r) for r in no_amount[:limit]]
    if not uncategorised and not no_amount:
        out += ["", "Nothing needs attention."]
    out += ["", REVIEW_NOTE]
    return "\n".join(out)


def tool_items_summary(args: dict) -> str:
    data = call("/receipts/items/summary", period_params(args))
    t = data["totals"]
    out = [f"{plural(t['items'], 'item')} · {money(t['amount'])} · "
           f"{t['uncategorised']} with no category of their own · {t['excluded']} ignored",
           "", "By category:", *bucket_lines(data["by_category"], "amount"),
           "", "By merchant:", *bucket_lines(data["by_merchant"], "amount")]
    cov = data.get("coverage") or {}
    if cov.get("under") or cov.get("over"):
        out += ["", "Receipts whose items don't add up to the printed total:",
                f"  {len(cov.get('under', []))} short, {len(cov.get('over', []))} over"]
    out += ["", REVIEW_NOTE]
    return "\n".join(out)


def check_category(category: str) -> str:
    match = next((c for c in CATEGORIES if c.lower() == (category or "").strip().lower()), None)
    if not match:
        raise ApiError(f"unknown category {category!r}. One of: {', '.join(CATEGORIES)}")
    return match


def edit(ref: str, **changes) -> str:
    result = call("/receipts/items/update", payload={"ref": ref, **changes})
    if result.get("failed"):
        raise ApiError("; ".join(f"{f.get('ref')}: {f.get('error')}" for f in result["failed"]))
    updated = result.get("updated") or []
    return "\n".join(item_line(r) for r in updated) or "nothing changed"


def tool_item_set_category(args: dict) -> str:
    return edit(args["ref"], category=check_category(args["category"]))


def tool_item_clear_category(args: dict) -> str:
    return edit(args["ref"], category=None)


def tool_item_set_description(args: dict) -> str:
    text = (args.get("description") or "").strip()
    if not text:
        raise ApiError("description cannot be empty")
    return edit(args["ref"], description=text)


def tool_item_ignore(args: dict) -> str:
    return edit(args["ref"], excluded=True)


def tool_item_unignore(args: dict) -> str:
    return edit(args["ref"], excluded=False)


def tool_items_backfill_notes(args: dict) -> str:
    apply = bool(args.get("apply"))
    data = call("/receipts/items/backfill",
                payload={"apply": apply, "receipt_id": args.get("receipt_id")})
    changes = data.get("changes") or []
    head = ("Applied: " if apply else "Preview, nothing written: ") + \
        f"{plural(data.get('receipts', len(changes)), 'receipt')}, " \
        f"{plural(data.get('items', 0), 'item')} lifted out of notes"
    lines = []
    for change in changes[:20]:
        added = change.get("added") or []
        lines.append(f"  {change.get('merchant') or '?'} {au_date(change.get('date'))} "
                     f"— {plural(len(added), 'item')}"
                     + (f", {change['duplicates']} already present" if change.get("duplicates") else ""))
        lines += [f"      {i.get('description')} {money(i.get('amount'))}" for i in added[:6]]
    tail = [] if apply else ["", "Call again with apply=true to write these."]
    return "\n".join([head, *lines, *tail])


def tool_categories(_args: dict) -> str:
    return "\n".join(["Categories (an item with none of its own follows its receipt):",
                      *(f"  {c}" for c in CATEGORIES)])


PERIOD_PROPS = {
    "month": {"type": "string", "description": "Restrict to one month, YYYY-MM."},
    "financial_year_to_date": {
        "type": "boolean",
        "description": "Restrict to the current Australian financial year (July-June) to date.",
    },
}

TOOLS = [
    {
        "name": "receipts_list",
        "description": "List receipts, most recent first. Returns each receipt's id, which "
                       "is the first half of an item ref.",
        "handler": tool_receipts_list,
        "schema": {**PERIOD_PROPS,
                   "query": {"type": "string", "description": "Text to match in the merchant, category, notes or any line item."},
                   "category": {"type": "string", "enum": CATEGORIES},
                   "merchant": {"type": "string"},
                   "limit": {"type": "integer", "description": "Default 25."}},
    },
    {
        "name": "receipt_add",
        "description": "File one new receipt read from a photo or typed out by the owner. Leave out "
                       "anything unreadable rather than guessing, and never call this for an image "
                       "that isn't a receipt. Refuses a receipt that matches one already filed.",
        "handler": tool_receipt_add,
        "schema": {"merchant": {"type": "string"},
                   "date": {"type": "string", "description": "Purchase date, YYYY-MM-DD."},
                   "total": {"type": "number", "description": "Grand total paid. Negative for a refund."},
                   "gst": {"type": "number", "description": "GST if printed."},
                   "currency": {"type": "string", "description": "ISO 4217 code. Default AUD."},
                   "category": {"type": "string", "enum": CATEGORIES},
                   "payment_method": {"type": "string"},
                   "items": {"type": "array", "description": "Line items as printed.", "items": {
                       "type": "object",
                       "properties": {"description": {"type": "string"},
                                      "amount": {"type": ["number", "null"]},
                                      "qty": {"type": ["number", "null"]}},
                       "required": ["description"],
                       "additionalProperties": False}},
                   "notes": {"type": "string", "description": "Anything unclear or worth flagging."},
                   "allow_duplicate": {"type": "boolean", "description": "Only once the owner confirms it is a separate purchase."}},
        "required": ["merchant", "category"],
    },
    {
        "name": "receipts_summary",
        "description": "Spend and GST totals by category and month, over whole receipts.",
        "handler": tool_receipts_summary,
        "schema": PERIOD_PROPS,
    },
    {
        "name": "items_review",
        "description": "What still needs a human decision: line items with no category of "
                       "their own, and items whose amount could not be read. Start here.",
        "handler": tool_items_review,
        "schema": {**PERIOD_PROPS, "limit": {"type": "integer", "description": "Per section. Default 25."}},
    },
    {
        "name": "items_list",
        "description": "List line items across receipts. Each row carries a ref of the form "
                       "<receipt-id>:<item-id>, which the edit tools take.",
        "handler": tool_items_list,
        "schema": {**PERIOD_PROPS,
                   "query": {"type": "string", "description": "Text to match in the item, merchant or category."},
                   "category": {"type": "string", "enum": CATEGORIES,
                                "description": "Effective category: an item's own, or its receipt's."},
                   "merchant": {"type": "string"},
                   "uncategorised": {"type": "boolean", "description": "Only items with no category of their own."},
                   "missing_amount": {"type": "boolean", "description": "Only items whose amount could not be read."},
                   "include_ignored": {"type": "boolean"},
                   "only_ignored": {"type": "boolean"},
                   "limit": {"type": "integer", "description": "Default 40."}},
    },
    {
        "name": "items_summary",
        "description": "Item-level totals by category and merchant, plus which receipts' items "
                       "do not add up to their printed total.",
        "handler": tool_items_summary,
        "schema": PERIOD_PROPS,
    },
    {
        "name": "item_set_category",
        "description": "Give one line item a category of its own, overriding its receipt's.",
        "handler": tool_item_set_category,
        "schema": {"ref": {"type": "string", "description": "<receipt-id>:<item-id>"},
                   "category": {"type": "string", "enum": CATEGORIES}},
        "required": ["ref", "category"],
    },
    {
        "name": "item_clear_category",
        "description": "Drop a line item's own category so it follows its receipt again.",
        "handler": tool_item_clear_category,
        "schema": {"ref": {"type": "string"}},
        "required": ["ref"],
    },
    {
        "name": "item_set_description",
        "description": "Rewrite a line item's description, for a docket abbreviation that is "
                       "unreadable later. The amount is never touched.",
        "handler": tool_item_set_description,
        "schema": {"ref": {"type": "string"}, "description": {"type": "string"}},
        "required": ["ref", "description"],
    },
    {
        "name": "item_ignore",
        "description": "Exclude a junk line (loyalty points, a subtotal, a personal item) from "
                       "the totals. It stays on the record so it still matches the docket; "
                       "there is no way to delete an item, by design.",
        "handler": tool_item_ignore,
        "schema": {"ref": {"type": "string"}},
        "required": ["ref"],
    },
    {
        "name": "item_unignore",
        "description": "Count an ignored line again.",
        "handler": tool_item_unignore,
        "schema": {"ref": {"type": "string"}},
        "required": ["ref"],
    },
    {
        "name": "items_backfill_notes",
        "description": "Find 'item:' / 'items:' lines left in older receipts' notes and turn "
                       "them into real line items. Previews by default.",
        "handler": tool_items_backfill_notes,
        "schema": {"apply": {"type": "boolean", "description": "Write the changes. Preview first."},
                   "receipt_id": {"type": "string", "description": "Limit to one receipt."}},
    },
    {
        "name": "categories",
        "description": "The categories this store accepts.",
        "handler": tool_categories,
        "schema": {},
    },
]

BY_NAME = {t["name"]: t for t in TOOLS}


def tool_descriptors() -> list[dict]:
    return [{
        "name": t["name"],
        "description": t["description"],
        "inputSchema": {
            "type": "object",
            "properties": t["schema"],
            "required": t.get("required", []),
            "additionalProperties": False,
        },
    } for t in TOOLS]


# ---- JSON-RPC --------------------------------------------------------------

def send(message: dict) -> None:
    sys.stdout.write(json.dumps(message) + "\n")
    sys.stdout.flush()


def reply(req_id, result: dict) -> None:
    send({"jsonrpc": "2.0", "id": req_id, "result": result})


def fail(req_id, code: int, message: str) -> None:
    send({"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}})


def handle(message: dict) -> None:
    method = message.get("method")
    req_id = message.get("id")
    params = message.get("params") or {}

    if method == "initialize":
        return reply(req_id, {
            "protocolVersion": params.get("protocolVersion") or PROTOCOL_VERSION,
            "capabilities": {"tools": {}},
            "serverInfo": {"name": NAME, "version": VERSION},
        })
    if method in ("notifications/initialized", "notifications/cancelled"):
        return
    if method == "ping":
        return reply(req_id, {})
    if method == "tools/list":
        return reply(req_id, {"tools": tool_descriptors()})
    if method == "tools/call":
        tool = BY_NAME.get(params.get("name"))
        if not tool:
            return fail(req_id, -32602, f"unknown tool {params.get('name')!r}")
        try:
            text = tool["handler"](params.get("arguments") or {})
        except ApiError as e:
            # A tool-level failure, not a protocol one: hand it back as content
            # so the agent can read and act on it.
            return reply(req_id, {"content": [{"type": "text", "text": str(e)}], "isError": True})
        except KeyError as e:
            return reply(req_id, {"content": [{"type": "text", "text": f"missing argument: {e}"}],
                                  "isError": True})
        except Exception as e:  # noqa: BLE001 - never take the server down on one tool
            return reply(req_id, {"content": [{"type": "text", "text": f"{type(e).__name__}: {e}"}],
                                  "isError": True})
        return reply(req_id, {"content": [{"type": "text", "text": text}]})

    if req_id is not None:
        fail(req_id, -32601, f"unknown method {method!r}")


def main() -> int:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            message = json.loads(line)
        except json.JSONDecodeError:
            send({"jsonrpc": "2.0", "id": None,
                  "error": {"code": -32700, "message": "parse error"}})
            continue
        try:
            handle(message)
        except Exception as e:  # noqa: BLE001
            print(f"{NAME}: {type(e).__name__}: {e}", file=sys.stderr)
            if message.get("id") is not None:
                fail(message["id"], -32603, str(e))
    return 0


if __name__ == "__main__":
    sys.exit(main())
