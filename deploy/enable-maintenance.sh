#!/usr/bin/env bash
# Install storage checks for both existing services. Run as root on the Trunk Call host.
set -euo pipefail
test "$(id -u)" = 0
test -x /usr/bin/node
for name in trunk-call-web trunk-call; do
  app=/opt/$name
  user=$(systemctl show -p User --value "$name")
  case "$name:$user" in
    trunk-call-web:trunkweb|trunk-call:trunkcall) ;;
    *) echo "Unexpected account for $name" >&2; exit 1 ;;
  esac
  test -f "$app/scripts/maintenance.ts"
  test -d "$app/data"
  test ! -L "$app/data"
  limit=$(sed -nE 's/^DAILY_RUPEES=([0-9]+)$/\1/p' "$app/.env")
  [[ "$limit" =~ ^[1-9][0-9]*$ ]]
  if grep -Eq '^TRUNK_WEB_DAY_LIMITS=.+' "$app/.env"; then
    echo "Configure the date-specific budget in the maintenance service first." >&2
    exit 1
  fi
  unit=/etc/systemd/system/$name-maintenance
  cat > "$unit.service" <<UNIT
[Unit]
Description=Trunk Call storage checks and daily snapshot for $name
After=local-fs.target
[Service]
Type=oneshot
User=$user
WorkingDirectory=$app
Environment=DAILY_RUPEES=$limit
ExecStart=/usr/bin/node scripts/maintenance.ts run
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
PrivateNetwork=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$app/data
TimeoutStartSec=120
UNIT
  cat > "$unit.timer" <<UNIT
[Unit]
Description=Check $name storage every ten minutes
[Timer]
OnBootSec=2min
OnUnitActiveSec=10min
RandomizedDelaySec=30
[Install]
WantedBy=timers.target
UNIT
  chmod 644 "$unit.service" "$unit.timer"
done
systemctl daemon-reload
for name in trunk-call-web trunk-call; do
  systemctl enable --now "$name-maintenance.timer"
done
for name in trunk-call-web trunk-call; do
  systemctl start "$name-maintenance.service"
  systemctl is-active "$name-maintenance.timer"
done
