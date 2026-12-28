# Deploying SparkKit Receipts on coastline-server

The receipts app is served at **https://receipts.circuitandsoil.au** — Caddy
serves the PWA from `/srv/sparkkit/receipts` and proxies `/api/*` to the
receipts API (`server.py`) on `127.0.0.1:8787`, which runs as its own
unprivileged `receipts` account.

## First-time setup

1. DNS: an `A` record for `receipts.circuitandsoil.au` pointing at the server.
2. On the server: `sudo bash deploy/install.sh` — clones/updates
   `/srv/sparkkit`, writes `/etc/sparkkit-receipts.env` (with a generated
   bearer token), starts the `sparkkit-receipts` systemd unit and adds the
   Caddy site.
3. Photo reading: there is no OpenClaw on this server, so it needs an
   Anthropic API key: `sudo receipts-set-key` prompts for it.
4. On the phone: open the site, Settings → Advanced: bearer token fallback,
   URL `https://receipts.circuitandsoil.au/api`, paste the token, Save & sync.
   The token is the `SPARKKIT_RECEIPTS_TOKEN` line in the env file. Password
   sign-in is off: the login endpoint has no limit on guesses.

## Updating

`sudo git -C /srv/sparkkit pull --ff-only`, then
`sudo systemctl restart sparkkit-receipts` (only needed for Python changes).

## Data

- Source of truth: `/var/lib/sparkkit-receipts/receipts.sqlite3` on the server.
- Ledger reaches it over HTTP through `codex-plugin/`, never as a file. The
  by-path wrappers in `receipts/` only work on the machine holding the database.
- Backup: `deploy/pull-backup.sh`, installed on the Mac as
  `~/receipts-backups/pull_backup.sh` and run nightly at 21:50 by launchd
  (`au.circuitandsoil.receipts-backup`). It checks each copy, keeps 60, and
  shows a notification if a run fails or the receipt count drops.
- Restore: stop the service, copy a backup over `receipts.sqlite3`, remove its
  `-wal`/`-shm` siblings, `chown receipts:receipts`, start the service.
- Loading an old CSV export: `scripts/import-export-csv.py`, safe to re-run.
- Never commit the database or the token.
