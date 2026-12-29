#!/usr/bin/env bash
# sudo trunk-call keys | ring | check | web on | web off | update | log
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
APP=/opt/trunk-call
ENV_FILE="$APP/.env"
WEB=/opt/trunk-call-web
WEB_REQUESTS_PER_HOUR=25

setting() { sed -n "s/^$1=//p" "$ENV_FILE" 2>/dev/null | head -1; }

# Asks until the value looks right, and never shows it.
ask() {
  local value
  while true; do
    read -rsp "$1: " value || [ -n "$value" ] || { echo "Nothing was entered." >&2; exit 1; }
    echo >&2
    value=$(tr -d '[:space:]' <<<"$value")
    if [[ "$value" =~ $2 ]]; then echo "  Looks right (${#value} letters)." >&2; printf '%s' "$value"; return; fi
    echo "  That is not it: ${#value} letters, expected $3. Try again." >&2
  done
}

public_name() {
  local token ip
  token=$(curl -fsS -m 5 -X PUT http://169.254.169.254/latest/api/token -H "X-aws-ec2-metadata-token-ttl-seconds: 60")
  ip=$(curl -fsS -m 5 -H "X-aws-ec2-metadata-token: $token" http://169.254.169.254/latest/meta-data/public-ipv4)
  echo "${ip//./-}.sslip.io"
}

# The secret goes in through a pipe, so it never shows in the list of running programs.
answers() {
  printf 'x-phone-secret: %s' "$(setting PHONE_SECRET)" | curl -s -m 15 -o /dev/null -w '%{http_code}' -X POST -H @- -H 'content-type: application/json' -d '{"interaction_id":"server-check"}' "$1/phone/wait" || true
}

check() {
  local url=$(setting PUBLIC_URL) code=""
  for _ in $(seq 1 20); do
    code=$(answers "$url")
    [ "$code" = 200 ] && break
    sleep 3
  done
  if [ "$code" != 200 ]; then
    echo "Not working yet (answer: $code). On this server itself: $(answers http://127.0.0.1:8788)."
    echo "If that says 200, open ports 80 and 443 in the AWS security group, then run: sudo trunk-call check"
    exit 1
  fi
  echo "Working. Put these addresses in Sarvam:"
  echo "  ask_operator       $url/phone/turn"
  echo "  wait_for_operator  $url/phone/wait"
  echo "  trunk-call-ended   $url/phone/ended"
}

# The phone line always, and the web page only while it is switched on.
write_caddy() {
  local name=$1
  if [ -f "$WEB/.env" ]; then
    printf '%s {\n\theader X-Robots-Tag noindex\n\thandle /internal/* {\n\t\trespond 404\n\t}\n\thandle /phone/* {\n\t\treverse_proxy 127.0.0.1:8788\n\t}\n\thandle {\n\t\treverse_proxy 127.0.0.1:8080\n\t}\n}\n' "$name" > /etc/caddy/Caddyfile
  else
    printf '%s {\n\treverse_proxy 127.0.0.1:8788\n}\n' "$name" > /etc/caddy/Caddyfile
  fi
  systemctl reload-or-restart caddy
}

web_browser() { runuser -u trunkweb -- env HOME=/home/trunkweb npx playwright install chromium; }

# The website runs under its own user with separate call and memory limits.
web_on() {
  local url key access limits="" daily="" per_call=""
  url=$(setting PUBLIC_URL); key=$(setting SARVAM_API_KEY); access=$(setting WEB_ACCESS || true)
  [ -n "$url" ] && [ -n "$key" ] || { echo "First run: sudo trunk-call keys"; exit 1; }
  id trunkweb >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin trunkweb
  [ -d "$WEB/.git" ] || git clone -q --depth 1 "$(git -C "$APP" remote get-url origin)" "$WEB"
  cd "$WEB" && npm ci --omit=dev --no-fund --no-audit && web_browser
  install -d -o trunkweb -g trunkweb "$WEB/data"
  # Keep explicit operator settings across updates, including a disabled daily cap.
  if [ -f "$WEB/.env" ]; then
    limits=$(sed -n 's/^TRUNK_WEB_DAY_LIMITS=//p' "$WEB/.env" | tail -1)
    daily=$(sed -n 's/^DAILY_RUPEES=//p' "$WEB/.env" | tail -1)
    per_call=$(sed -n 's/^WEB_CALL_RUPEES=//p' "$WEB/.env" | tail -1)
  fi
  umask 077
  cat > "$WEB/.env" <<SETTINGS
SARVAM_API_KEY=$key
PORT=8080
PUBLIC_URL=$url
TRUST_PROXY=1
TRUNK_BIND_HOST=127.0.0.1
WEB_ACCESS=${access:-open}
WEB_INVITE_HASHES=$(setting WEB_INVITE_HASHES || true)
WEB_SECURE_COOKIE=1
WEB_CALL_RUPEES=${per_call:-15}
DAILY_RUPEES=${daily:-0}
MAX_ACTIVE_CALLS=2
MAX_CALL_MINUTES=4
MAX_CALLS_PER_IP_PER_HOUR=$WEB_REQUESTS_PER_HOUR
${limits:+TRUNK_WEB_DAY_LIMITS=$limits}
SETTINGS
  chown trunkweb:trunkweb "$WEB/.env"
  umask 022
  cat > /etc/systemd/system/trunk-call-web.service <<'UNIT'
[Unit]
Description=Trunk Call web page
After=network-online.target
Wants=network-online.target
ConditionPathExists=/opt/trunk-call-web/.env

[Service]
User=trunkweb
Environment=HOME=/home/trunkweb
WorkingDirectory=/opt/trunk-call-web
ExecStart=/usr/bin/node --env-file=.env src/server.ts
Restart=always
RestartSec=3
MemoryMax=1000M
CPUWeight=50
OOMScoreAdjust=500
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
InaccessiblePaths=-/opt/trunk-call
# Websites must never reach the cloud account through this server.
IPAddressDeny=169.254.169.254

[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload
  systemctl enable -q trunk-call-web
  systemctl restart trunk-call-web
  write_caddy "${url#https://}"
  for _ in $(seq 1 20); do
    if curl -fsS -m 10 "$url/api/info" 2>/dev/null | grep -q '"inviteRequired"'; then
      echo "The web page is open: $url"
      echo "Estimated limit per live call: ₹${per_call:-15}. To close it: sudo trunk-call web off"
      if [ "${daily:-0}" = 0 ]; then echo "No daily API spending cap."; fi
      return
    fi
    sleep 3
  done
  echo "The web page does not answer yet. Look here: sudo journalctl -u trunk-call-web -n 40"; exit 1
}

web_off() {
  systemctl disable -q --now trunk-call-web 2>/dev/null || true
  rm -f "$WEB/.env"
  write_caddy "$(setting PUBLIC_URL | sed 's|^https://||')"
  echo "The web page is closed. The phone line stays on."
}

case "${1:-}" in
  keys)
    echo "Paste each value and press Enter. Nothing is shown while you paste."
    key=$(ask "Sarvam API key" '^[A-Za-z0-9_-]{20,120}$' "20 or more letters, digits, - or _")
    secret=$(ask "Phone secret (the one saved in Sarvam)" '^[A-Za-z0-9]{40,64}$' "40 to 64 letters and digits")
    name=$(public_name)
    voice=$(grep '^VOICE_' "$ENV_FILE" 2>/dev/null || true)
    kept=$(grep -E '^(TRUNK_BULLETIN_WEB|MAX_RINGS_PER_DAY|TRUNK_WEB_DAY_LIMITS|SPONSORED_MISSED_CALLS|SPONSORED_DAILY_LIMIT|SPONSORED_CALLER_LIMIT|CONNECT_ENABLED|CONNECT_KEY)=' "$ENV_FILE" 2>/dev/null || true)
    language=$(setting PHONE_LANGUAGE || true)
    hashes=$(setting WEB_INVITE_HASHES || true)
    callers=$(setting PHONE_INVITE_HASHES || true)
    web_access=$(setting WEB_ACCESS || true)
    phone_access=$(setting PHONE_ACCESS || true)
    daily=$(setting DAILY_RUPEES || true)
    per_call=$(setting PHONE_CALL_RUPEES || true)
    umask 077
    cat > "$ENV_FILE" <<SETTINGS
SARVAM_API_KEY=$key
PHONE_SECRET=$secret
PHONE_PORT=8788
PHONE_LANGUAGE=${language:-te}
TRUNK_BIND_HOST=127.0.0.1
PHONE_ACCESS=${phone_access:-open}
PHONE_INVITE_HASHES=$callers
WEB_ACCESS=${web_access:-open}
WEB_INVITE_HASHES=$hashes
WEB_SECURE_COOKIE=1
PUBLIC_URL=https://$name
PHONE_CALL_RUPEES=${per_call:-15}
DAILY_RUPEES=${daily:-0}
MAX_ACTIVE_CALLS=2
$voice
$kept
SETTINGS
    chown trunkcall:trunkcall "$ENV_FILE"
    umask 022
    if [ -f "$WEB/.env" ]; then
      sed -i "s|^SARVAM_API_KEY=.*|SARVAM_API_KEY=$key|" "$WEB/.env"
      systemctl restart trunk-call-web
    fi
    systemctl restart trunk-call
    write_caddy "$name"
    check
    ;;
  # Reads the Voice Agents key, the organisation and the workspace, one on each line.
  ring)
    [ -f "$ENV_FILE" ] || { echo "First run: sudo trunk-call keys"; exit 1; }
    voice=$(cd "$APP" && node deploy/ring-settings.ts) || { echo "Nothing was changed."; exit 1; }
    umask 077
    { grep -v '^VOICE_' "$ENV_FILE" | sed '/^$/d'; echo "$voice"; } > "$ENV_FILE.new"
    chown trunkcall:trunkcall "$ENV_FILE.new"
    mv "$ENV_FILE.new" "$ENV_FILE"
    systemctl restart trunk-call
    check >/dev/null && echo "Done. The server can now ring people back. No call was made."
    ;;
  check) check ;;
  web)
    case "${2:-}" in
      on) web_on ;;
      off) web_off ;;
      *) echo "Use: sudo trunk-call web on | web off"; exit 1 ;;
    esac
    ;;
  update)
    cd "$APP" && git pull --ff-only && npm ci --omit=dev
    runuser -u trunkcall -- env HOME=/home/trunkcall npx playwright install chromium
    systemctl restart trunk-call && check
    if [ -f "$WEB/.env" ]; then (cd "$WEB" && git pull --ff-only); web_on; fi
    ;;
  log) journalctl -u trunk-call -n 60 --no-pager ;;
  *) echo "Use: sudo trunk-call keys | ring | check | web on | web off | update | log" ;;
esac
