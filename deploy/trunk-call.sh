#!/usr/bin/env bash
# sudo trunk-call keys | check | update | log
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
APP=/opt/trunk-call
ENV_FILE="$APP/.env"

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

case "${1:-}" in
  keys)
    echo "Paste each value and press Enter. Nothing is shown while you paste."
    key=$(ask "Sarvam API key" '^[A-Za-z0-9_-]{20,120}$' "20 or more letters, digits, - or _")
    secret=$(ask "Phone secret (the one saved in Sarvam)" '^[A-Za-z0-9]{40,64}$' "48 letters and digits")
    name=$(public_name)
    umask 077
    cat > "$ENV_FILE" <<SETTINGS
SARVAM_API_KEY=$key
PHONE_SECRET=$secret
PHONE_PORT=8788
PHONE_LANGUAGE=te
PUBLIC_URL=https://$name
DAILY_RUPEES=100
MAX_ACTIVE_CALLS=2
SETTINGS
    chown trunkcall:trunkcall "$ENV_FILE"
    umask 022
    # Only the phone line is public. The web page stays closed, because anyone could spend the credits there.
    printf '%s {\n\treverse_proxy 127.0.0.1:8788\n}\n' "$name" > /etc/caddy/Caddyfile
    systemctl restart trunk-call
    systemctl reload-or-restart caddy
    check
    ;;
  check) check ;;
  update)
    cd "$APP" && git pull --ff-only && npm ci --omit=dev
    runuser -u trunkcall -- env HOME=/home/trunkcall npx playwright install chromium
    systemctl restart trunk-call && check
    ;;
  log) journalctl -u trunk-call -n 60 --no-pager ;;
  *) echo "Use: sudo trunk-call keys | check | update | log" ;;
esac
