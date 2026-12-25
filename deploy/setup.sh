#!/usr/bin/env bash
# Puts Trunk Call on a new Ubuntu 24.04 server. Run once, as root. It holds no keys: "sudo trunk-call keys" asks for them.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
export DEBIAN_FRONTEND=noninteractive
APP=/opt/trunk-call
REPO=${REPO:-https://github.com/JakkulaVeerababu/trunk-call.git}

echo "1/5 Extra memory on disk, for busy moments"
if [ ! -f /swapfile ] && [ -z "${NO_SWAP:-}" ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi

echo "2/5 Node.js and Caddy"
apt-get update
apt-get install -y ca-certificates curl git gnupg fonts-noto-core
curl -fsSL https://deb.nodesource.com/setup_26.x | bash -
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt -o /etc/apt/sources.list.d/caddy-stable.list
chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
apt-get update
apt-get install -y nodejs caddy

echo "3/5 Trunk Call"
id trunkcall >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin trunkcall
[ -d "$APP/.git" ] || git clone --depth 1 "$REPO" "$APP"
cd "$APP"
npm ci --omit=dev
install -d -o trunkcall -g trunkcall "$APP/data"

echo "4/5 The browser the operator uses"
npx playwright install-deps chromium
runuser -u trunkcall -- env HOME=/home/trunkcall npx playwright install chromium

echo "5/5 Start by itself, now and after every restart"
cat > /etc/systemd/system/trunk-call.service <<'UNIT'
[Unit]
Description=Trunk Call
After=network-online.target
Wants=network-online.target
ConditionPathExists=/opt/trunk-call/.env

[Service]
User=trunkcall
Environment=HOME=/home/trunkcall
WorkingDirectory=/opt/trunk-call
ExecStart=/usr/bin/node --env-file=.env src/server.ts
Restart=always
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
# Websites must never reach the cloud account through this server.
IPAddressDeny=169.254.169.254

[Install]
WantedBy=multi-user.target
UNIT
ln -sf "$APP/deploy/trunk-call.sh" /usr/local/bin/trunk-call
chmod +x "$APP/deploy/trunk-call.sh"
if [ -d /run/systemd/system ]; then systemctl daemon-reload && systemctl enable trunk-call; fi
echo "Ready. Now run: sudo trunk-call keys"
