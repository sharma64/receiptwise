# ReceiptWise — Codex plugin

Gives a Codex agent the receipt tooling from this repo: an MCP server over a
running `sparkkit-receipts` API, and two skills that carry the review rules
with them.

## Install

The repo doubles as a plugin marketplace (`.agents/plugins/marketplace.json`):

```sh
codex plugin marketplace add sharma64/receiptwise
codex plugin add receiptwise@sparkkit
```

From a local checkout instead:

```sh
codex plugin marketplace add /path/to/sparkkit
codex plugin add receiptwise@sparkkit
```

## Point it at a server

The plugin is a client. It needs a receipts server (`receipts/server.py`,
deployed per `deploy/DEPLOY.md`) and these in the environment Codex runs in:

| Variable | |
| --- | --- |
| `SPARKKIT_RECEIPTS_URL` | base URL of the API, e.g. `https://receipts.example.com/api`. Default `http://127.0.0.1:8787`. |
| `SPARKKIT_RECEIPTS_TOKEN` | bearer token. Omit only if the server has none. |
| `SPARKKIT_RECEIPTS_TIMEOUT` | seconds per request. Default 20. |

`.mcp.json` declares those as `env_vars`, so Codex forwards them from your
own environment rather than storing a token in the repo.

On a Mac with Python from python.org, https URLs can fail with
`CERTIFICATE_VERIFY_FAILED`. Set `SSL_CERT_FILE=/etc/ssl/cert.pem` as well.

Check it from a shell before blaming the plugin:

```sh
curl -s -H "authorization: Bearer $SPARKKIT_RECEIPTS_TOKEN" \
  "$SPARKKIT_RECEIPTS_URL/health"
```

## Tools

| Tool | |
| --- | --- |
| `receipts_list` | receipts, newest first, with their ids |
| `receipt_add` | file one new receipt; refuses one that matches a receipt already filed |
| `receipts_summary` | spend and GST by category and month |
| `items_review` | what needs a human: no category of its own, or no amount read |
| `items_list` | line items, each with its `<receipt-id>:<item-id>` ref |
| `items_summary` | item totals, and receipts whose items don't add up |
| `item_set_category` / `item_clear_category` | give an item its own category, or let it follow its receipt |
| `item_set_description` | expand a docket abbreviation |
| `item_ignore` / `item_unignore` | leave a junk line out of the totals, or count it again |
| `items_backfill_notes` | lift `item:` lines out of older receipts' notes (previews first) |
| `categories` | the categories this store accepts |

## What it deliberately cannot do

No deleting, of a receipt or an item. No editing an amount. Both are
guardrails from `AGENTS.md`, not oversights: deleting a receipt needs the
owner's explicit approval one at a time, junk lines are excluded from totals
rather than removed, and amounts stay as extracted so a record still matches
the docket it came from. Nothing here spawns a shell or a subprocess either —
every tool is one HTTP call.

Reading the photo is not here either: the agent does that itself, then files what
it read with `receipt_add`. That tool takes no id, so it can only add.

## Layout

```
.codex-plugin/plugin.json   manifest
.mcp.json                   the MCP server declaration
server/receipts_mcp.py      stdlib-only MCP server over the receipts API
skills/receipt-items/       reviewing and categorising line items
skills/receipt-totals/      spend, GST, financial years, BAS quarters
```

`server/receipts_mcp.py` can be run by hand for debugging — it speaks
newline-delimited JSON-RPC on stdin/stdout, so `{"jsonrpc":"2.0","id":1,
"method":"tools/list"}` piped into it prints the catalogue.
