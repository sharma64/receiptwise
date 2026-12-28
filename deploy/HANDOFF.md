# Handoff: ReceiptWise recovery and rebuild

Written for a session running **on Sharma's Mac**, which can reach the servers
and DNS that a cloud session cannot. Delete this file once the rebuild settles.

Repo: `sharma64/receiptwise` (GitHub still answers to the old name `sparkkit`).
Branch: `claude/sparkkit-receipt-items-uu3rbv` — 2 commits ahead of `main`.
`main` is at `fe90645` (PR #12 merged: itemisation, iOS shell, Codex plugin).

---

## 1. What happened

- **forgevps is gone.** It held the receipts SQLite database — the master copy
  of every receipt and line item. It was never committed to git (repo rules
  forbid it), so GitHub does not have it.
- **Ledger** (the OpenClaw finance agent) did the itemising and storing, but
  kept no separate copy: it wrote into that same file, inside its own working
  folder on that box.
- **OpenClaw is being rebuilt locally and sandboxed.**
- **There is a new server**, hosting the Coastline Assistants page and a
  "general cleaner hub". Its hostname, stack and capabilities are unknown to
  the previous session — establish these first.

## 2. Urgent: recover the phone's copy

The PWA keeps a full local copy of every receipt it synced — records, line
items and docket photos — in the browser's IndexedDB.

**Status so far:** opening the old URL in Safari with Airplane Mode on loaded
nothing. That means the cached app shell was evicted, and iOS clears the cache
and the database together under the same ~7-day rule for sites not added to the
Home Screen (it was a plain Safari tab). **The data is probably gone.** This is
a confirmation attempt, not a likely rescue — but it costs little.

### What to do

1. Point `receipts.circuitandsoil.au` DNS at the new server.
2. Serve **only** `deploy/recovery/recover.html` there as a static file over
   HTTPS. Do **not** stand up `/api`.
3. Open `https://receipts.circuitandsoil.au/recover.html` on the phone.

Caddy:

```
receipts.circuitandsoil.au {
    root * /srv/receipts-recovery
    file_server
}
```

### Two things that are not negotiable

**The hostname.** Browsers scope storage per origin. Data written at
`https://receipts.circuitandsoil.au` is readable only from that exact
hostname — not a subdomain, not an IP, not localhost, not a tunnel.

**No `/api`.** The app's sync ends with:

```js
const { receipts } = await serverFetch('/receipts');
...
for (const [id, r] of localById) {
  if (!serverIds.has(id) && !r._dirty) await dbDelete(id);
}
```

`serverFetch` throws on anything but a clean success (no DNS, refused, 404,
401), and the throw lands before the delete loop — so a *missing* API is safe.
The dangerous case is an API answering **200 with an empty list**: that reads as
"the server has no receipts" and the phone's copy is deleted to match.
`recover.html` contains no sync code at all, which sidesteps this regardless.

(For reference, `btn-save-server` is *not* the danger — it marks every local
record dirty before syncing, so pointing the app at a fresh server uploads
rather than wipes. The risk is the automatic sync at boot, `app.js:1028`.)

### Storage details

- database `sparkkit-receipts`, version 1
- object store `receipts`, keyPath `id`
- `scripts/rescue-indexeddb.js` does the same job from a Safari Web Inspector
  console, if a page on that origin can be reached another way

### If it reports nothing

In rough order of promise:

1. **Discord / iCloud** — receipts filed by chat still have their original
   photos in those conversations. This is the realistic path: the images are
   the actual evidence and the rebuilt setup can re-extract them.
2. A database snapshot from the old server, if one was ever taken.
3. Any other device that used the site and still holds its own copy.

## 3. Then: decide where things live

Two constraints drive this.

**Ledger's wrappers need the database as a local file.**
`receipts/receipt_items.py` imports `server` in-process and opens the SQLite
file directly by path. It cannot work across a network.

**Extraction only runs where the openclaw CLI is.** `extract_receipt()` picks
its backend with `shutil.which("openclaw")`; without it, the endpoint needs
`ANTHROPIC_API_KEY` in the server's environment. A sandboxed CLI on the Mac is
not reachable from a remote API.

So:

| | phone syncs from anywhere | Ledger keeps by-path wrappers | extraction |
|---|---|---|---|
| DB on new server | yes | **no** — must use HTTP | needs openclaw there, else an API key |
| DB local by OpenClaw | no (LAN only) | yes | works, no key |

**If the DB goes on the new server, `codex-plugin/` is already the answer for
Ledger.** It is a pure HTTP client — no filesystem, no subprocess, no wrapper
invoked by path — so Ledger talks to the API through its MCP server instead,
and the sandbox needs no DB file and no openclaw hole. That was built for
stdout safety but it solves this exactly.

### Sandbox notes for the local OpenClaw rebuild

- Ledger must call wrappers **directly by path** — never through `/bin/bash -lc`,
  `bash -c`, pipes, heredocs or chained shell commands. This is a standing rule.
- If keeping by-path wrappers, the sandbox needs read/write on the SQLite file,
  not just exec.

## 4. Back up first, polish later

The loss happened because the only durable copy lived on one box and the
phone's copy was a cache with a seven-day fuse. Before anything else gets
polished, schedule a dump of the database somewhere off that machine.

## 5. Stale docs to fix once the shape is known

- `deploy/DEPLOY.md` — titled "Deploying SparkKit Receipts on forgevps", gives a
  dead IP, and documents `/srv/sparkkit` + `git pull` + `systemctl restart`.
- `AGENTS.md` — names forgevps as Ledger's host (L3, L42, L48), puts the DB in
  Ledger's clone there (L66), and points at
  `~/.openclaw/workspace-ledger/bin/` (L54-55, L61).
- `deploy/APPSTORE.md` L78-79 and `codex-plugin/.codex-plugin/plugin.json` L15 —
  support and privacy URLs on the dead hostname.
- `receipts/privacy.html` / `receipts/support.html` — contact address
  `hello@coastlineassistants.au` is a **placeholder and not real**. Apple checks
  it; fix before any submission.

## 6. App Store status

Everything code-side is done and verified (CORS, bearer auth for the native
shell, screenshots, listing copy in `deploy/APPSTORE.md`). It is blocked only on
hosting: Apple needs the privacy and support pages live, and the app needs a
reachable server to be useful at all. Archiving needs a Mac.

## 7. Known issue, deliberately deferred

Item review state can be silently overwritten. `/receipts/upsert` is
unconditional last-write-wins — `server.py` reads no revision, and the client's
`_rev`/`_dirty` are stripped by `stripLocalMetadata` before the POST. A device
holding a stale copy can push it back and revert another device's item
categories. Latent until two devices sync to one server.

It cannot be fixed by preferring stored state: the phone's only write path for
review state *is* the full-receipt upsert (`editItems()` mutates IndexedDB and
syncs the whole record; the app never calls `/receipts/items/update`). Needs a
per-item `updated_at` stamp as a tiebreaker. Full proposal is on the open review
thread on PR #12, `receipts/items.py:150`.

## 8. Guardrails that still apply

- Dependency-free: vanilla JS in the apps, stdlib-only Python.
- Amounts are never edited; items are never deleted — junk lines are *excluded*
  from totals instead. There is deliberately no item-delete path.
- Deleting a receipt needs Sharma's explicit approval, one at a time.
- Tax-facing output must carry: "Review AI-extracted amounts before lodging."
- `main` is protected — branch and merge via PR.
- Never commit the SQLite DB, tokens, or downloaded receipt images.
