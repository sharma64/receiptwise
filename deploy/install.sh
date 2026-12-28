#!/usr/bin/env bash
# One-time setup for receipts.circuitandsoil.au on coastline-server.
# Run as: sudo bash deploy/install.sh   (re-running is safe)
set -euo pipefail

REPO=https://github.com/sharma64/receiptwise.git
SRV=/srv/sparkkit
ENV_FILE=/etc/sparkkit-receipts.env
HERE=$(cd "$(dirname "$0")" && pwd)

id receipts >/dev/null 2>&1 || useradd --system --home-dir /var/lib/sparkkit-receipts --shell /usr/sbin/nologin receipts

if [ ! -d "$SRV/.git" ]; then
  git clone "$REPO" "$SRV"
else
  git -C "$SRV" pull --ff-only
fi

if [ ! -f "$ENV_FILE" ]; then
  (umask 077; cat > "$ENV_FILE" <<EOF
SPARKKIT_RECEIPTS_DB=/var/lib/sparkkit-receipts/receipts.sqlite3
SPARKKIT_RECEIPTS_TOKEN=$(openssl rand -hex 32)
SPARKKIT_RECEIPTS_HOST=127.0.0.1
SPARKKIT_RECEIPTS_PORT=8787
# Reads receipt photos. Set it with: sudo receipts-set-key
ANTHROPIC_API_KEY=
EOF
  )
fi
grep -q '^ANTHROPIC_API_KEY=.' "$ENV_FILE" || echo "NOTE: no Anthropic key yet, so photo scans will fail. Add one with: sudo receipts-set-key"

install -m 755 "$HERE/receipts-set-key" /usr/local/sbin/receipts-set-key
install -m 644 "$HERE/sparkkit-receipts.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable sparkkit-receipts
systemctl restart sparkkit-receipts

if grep -q '^receipts\.circuitandsoil\.au' /etc/caddy/Caddyfile; then
  echo "NOTE: Caddy already has a receipts block; left as is."
else
  cp -p /etc/caddy/Caddyfile /etc/caddy/Caddyfile.bak-receipts-install
  cat "$HERE/Caddyfile.receipts" >> /etc/caddy/Caddyfile
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile || { cp -p /etc/caddy/Caddyfile.bak-receipts-install /etc/caddy/Caddyfile; exit 1; }
  systemctl reload caddy
fi

for _ in 1 2 3 4 5 6 7 8 9 10; do
  curl -fsS http://127.0.0.1:8787/health 2>/dev/null && { echo " ← API healthy"; exit 0; }
  sleep 1
done
echo "API did not come up: journalctl -u sparkkit-receipts"; exit 1
