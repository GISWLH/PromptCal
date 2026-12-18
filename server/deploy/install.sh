#!/usr/bin/env bash
# Idempotent installer for the PromptCal server (Ubuntu, Node >= 24, run as root).
# Usage: PUBLIC_HOST=<ip-or-domain> PORT=8790 bash install.sh /path/to/uploaded/server
set -euo pipefail

SRC="${1:?source dir}"
PUBLIC_HOST="${PUBLIC_HOST:?PUBLIC_HOST required}"
PORT="${PORT:-8790}"
APP=/opt/promptcal
DATA=/var/lib/promptcal
ETC=/etc/promptcal

node -e 'const [a]=process.versions.node.split(".");if(+a<24){console.error("Node >= 24 required");process.exit(1)}'

id promptcal >/dev/null 2>&1 || useradd --system --home "$DATA" --shell /usr/sbin/nologin promptcal
mkdir -p "$APP" "$DATA" "$ETC"
rm -rf "$APP/src" && cp -r "$SRC/src" "$SRC/package.json" "$APP/"
chown -R root:root "$APP" && chmod -R a+rX "$APP"
chown promptcal:promptcal "$DATA" && chmod 700 "$DATA"

# --- private CA + server certificate (pinned by the desktop app) ---
if [ ! -f "$ETC/ca.key" ]; then
  openssl ecparam -name prime256v1 -genkey -noout -out "$ETC/ca.key"
  openssl req -x509 -new -key "$ETC/ca.key" -sha256 -days 3650 -subj "/CN=PromptCal Private CA" \
    -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" -out "$ETC/ca.crt"
fi
if [ ! -f "$ETC/server.crt" ] || ! openssl x509 -in "$ETC/server.crt" -noout -ext subjectAltName 2>/dev/null | grep -q "$PUBLIC_HOST"; then
  if [[ "$PUBLIC_HOST" =~ ^[0-9.]+$ ]]; then SAN="IP:$PUBLIC_HOST"; else SAN="DNS:$PUBLIC_HOST"; fi
  openssl ecparam -name prime256v1 -genkey -noout -out "$ETC/server.key"
  openssl req -new -key "$ETC/server.key" -subj "/CN=$PUBLIC_HOST" -out "$ETC/server.csr"
  printf "subjectAltName=%s\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\n" "$SAN" > "$ETC/server.ext"
  openssl x509 -req -in "$ETC/server.csr" -CA "$ETC/ca.crt" -CAkey "$ETC/ca.key" -CAcreateserial -days 825 -sha256 \
    -extfile "$ETC/server.ext" -out "$ETC/server.crt"
  rm -f "$ETC/server.csr" "$ETC/server.ext"
fi
chown root:promptcal "$ETC/server.key" && chmod 640 "$ETC/server.key"
chmod 600 "$ETC/ca.key"

# --- environment (secrets generated once) ---
if [ ! -f "$ETC/env" ]; then
  cat > "$ETC/env" <<EOF
HOST=0.0.0.0
PORT=$PORT
DATA_DIR=$DATA
API_TOKEN=$(openssl rand -hex 32)
ICS_SECRET=$(openssl rand -hex 16)
TLS_CERT=$ETC/server.crt
TLS_KEY=$ETC/server.key
APP_TZ=Asia/Shanghai
SYNC_INTERVAL_SEC=120
EOF
fi
chown root:promptcal "$ETC/env" && chmod 640 "$ETC/env"

cat > /etc/systemd/system/promptcal.service <<EOF
[Unit]
Description=PromptCal calendar server
After=network-online.target
Wants=network-online.target

[Service]
User=promptcal
Group=promptcal
Environment=PROMPTCAL_ENV=$ETC/env
EnvironmentFile=$ETC/env
WorkingDirectory=$APP
ExecStart=$(command -v node) --disable-warning=ExperimentalWarning $APP/src/main.ts
Restart=always
RestartSec=3
MemoryMax=300M
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$DATA

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable promptcal >/dev/null
systemctl restart promptcal

if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw status | grep -q "^$PORT/tcp " || ufw allow "$PORT/tcp" comment 'PromptCal' >/dev/null
fi

# Daily DB backup (keeps 14 days).
cat > /etc/cron.daily/promptcal-backup <<EOF
#!/bin/sh
mkdir -p $DATA/backups
sqlite3 $DATA/promptcal.db ".backup '$DATA/backups/promptcal-\$(date +%F).db'" 2>/dev/null || true
find $DATA/backups -name 'promptcal-*.db' -mtime +14 -delete
chown -R promptcal:promptcal $DATA/backups
EOF
chmod 755 /etc/cron.daily/promptcal-backup

sleep 2
systemctl is-active promptcal
curl -s --cacert "$ETC/ca.crt" "https://$PUBLIC_HOST:$PORT/healthz" || curl -sk "https://127.0.0.1:$PORT/healthz"
echo
