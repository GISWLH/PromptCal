#!/usr/bin/env bash
# Deploy from this machine to the server over SSH, then write a connection bundle for the desktop app.
# Usage: bash server/deploy/deploy.sh <ssh-host> <public-host> [port]
# Defaults can live in server/deploy/.env (git-ignored): SSH_HOST=..., PUBLIC_HOST=..., PORT=...
set -euo pipefail
ENV_FILE="$(cd "$(dirname "$0")" && pwd)/.env"
if [ -f "$ENV_FILE" ]; then . "$ENV_FILE"; fi
HOST="${1:-${SSH_HOST:-}}"
PUBLIC_HOST="${2:-${PUBLIC_HOST:-}}"
PORT="${3:-${PORT:-8790}}"
if [ -z "$HOST" ] || [ -z "$PUBLIC_HOST" ]; then
  echo "Usage: bash server/deploy/deploy.sh <ssh-host> <public-host> [port]" >&2
  echo "   or: put SSH_HOST and PUBLIC_HOST in server/deploy/.env and run it with no arguments." >&2
  exit 1
fi
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$ROOT/deploy-out"

ssh "$HOST" 'rm -rf /tmp/promptcal-upload && mkdir -p /tmp/promptcal-upload'
scp -q -r "$ROOT/server/src" "$ROOT/server/package.json" "$ROOT/server/deploy/install.sh" "$HOST:/tmp/promptcal-upload/"
ssh "$HOST" "PUBLIC_HOST=$PUBLIC_HOST PORT=$PORT bash /tmp/promptcal-upload/install.sh /tmp/promptcal-upload && rm -rf /tmp/promptcal-upload"

# Connection bundle (contains the API token: keep it private; deploy-out/ is git-ignored).
mkdir -p "$OUT"
TOKEN="$(ssh "$HOST" "grep '^API_TOKEN=' /etc/promptcal/env | cut -d= -f2")"
ssh "$HOST" 'cat /etc/promptcal/ca.crt' > "$OUT/ca.crt"
python - "$OUT" "https://$PUBLIC_HOST:$PORT" "$TOKEN" <<'EOF'
import json, sys, pathlib
out, url, token = sys.argv[1:4]
ca = pathlib.Path(out, 'ca.crt').read_text()
pathlib.Path(out, 'connection.json').write_text(json.dumps({'serverUrl': url, 'token': token, 'caPem': ca}, indent=2))
EOF
echo "Bundle written to $OUT/connection.json"
