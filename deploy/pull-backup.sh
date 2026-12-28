#!/bin/bash
# Nightly copy of the live receipts database onto the Mac. The server is the
# only live copy, and losing the last one lost everything. Never overwrites a
# copy, and only prunes after a new one is checked. Run by launchd.
set -uo pipefail
DEST="$HOME/receipts-backups"
KEEP=60
umask 077
mkdir -p "$DEST"
tmp="$DEST/.incoming-$$"
trap 'rm -f "$tmp"' EXIT
# immutable: just look. A plain open of a WAL database leaves -wal/-shm files.
ask() { /usr/bin/sqlite3 "file:$1?immutable=1" "$2" 2>/dev/null; }
notify() { osascript -e "display notification \"$1\" with title \"Receipts backup\"" >/dev/null 2>&1; }
fail() { echo "$(date '+%F %T') FAILED: $1"; notify "FAILED: $1"; exit 1; }
ok=0
for try in 1 2 3 4 5; do   # the wifi may still be waking up
  # sqlite's own backup, so a write in progress cannot give a torn copy. As the
  # service's user: root would leave files behind that the service can't open.
  if ssh -o BatchMode=yes -o ConnectTimeout=20 coastline-server 'cd / && sudo -u receipts python3 -' > "$tmp" <<'PY'
import sqlite3, sys
src = sqlite3.connect("file:/var/lib/sparkkit-receipts/receipts.sqlite3?mode=rw", uri=True)
mem = sqlite3.connect(":memory:")
src.backup(mem)
sys.stdout.buffer.write(mem.serialize())
PY
  then ok=1; break; fi
  [ "$try" -lt 5 ] && sleep 60
done
[ "$ok" = 1 ] || fail "Could not reach the server"
[ "$(ask "$tmp" 'PRAGMA integrity_check')" = ok ] || fail "The copy was damaged"
n=$(ask "$tmp" 'SELECT count(*) FROM receipts')
[ "${n:-0}" -gt 0 ] || fail "The copy had no receipts in it"
last=$(ls -1t "$DEST"/receipts-*.sqlite3 2>/dev/null | head -1)
prev=0; [ -n "$last" ] && prev=$(ask "$last" 'SELECT count(*) FROM receipts')
final="$DEST/receipts-$(date +%Y%m%d-%H%M%S).sqlite3"
mv "$tmp" "$final" || fail "Could not save the copy"
if [ "$n" -lt "${prev:-0}" ]; then
  # Keep every older copy until someone has looked.
  echo "$(date '+%F %T') WARNING: receipts went from $prev to $n -> $final"
  notify "Receipts dropped from $prev to $n. Older copies kept."
  exit 0
fi
ls -1t "$DEST"/receipts-*.sqlite3 | tail -n +$((KEEP + 1)) | while read -r old; do rm -f "$old"; done
echo "$(date '+%F %T') OK: $n receipts -> $final"
