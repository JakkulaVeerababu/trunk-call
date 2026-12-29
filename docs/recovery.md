# Scheduler and cooperative recovery

Run maintenance separately as each installation’s service account. Nothing in this tool contacts a provider, sends a call, changes the live queue or starts the application. Keep the files and logs private. Use a current Node 24 LTS release or newer.

| Installation | User | Working directory |
| --- | --- | --- |
| Browser | `trunkweb` | `/opt/trunk-call-web` |
| Phone | `trunkcall` | `/opt/trunk-call` |

## Check an installation

```sh
node scripts/maintenance.ts check
node scripts/maintenance.ts run
```

**check** reads the active SQLite files and today's spend log. It expects the committed schedule, migration marker and no retired JSON queue. It checks SQLite integrity and foreign keys, queue structure and any cooperative snapshot. It reports only aggregate activity, estimated rupees and fixed warning names. No spend log yet means unknown spend. The default `DAILY_RUPEES=0` disables daily spending alerts while retaining spend totals, log validation and storage checks. Set `DAILY_RUPEES` and any date-specific `TRUNK_WEB_DAY_LIMITS` to match that service. The daily boundary is midnight in India.

**run** also creates a local snapshot on the first successful run of each Indian calendar day, verifies it on later runs and retains seven calendar dates. A failed verification stops cleanup. A missing cooperative with previous backups generates an alert and suspends expiry. Any unrecognised files inside an expired managed snapshot block deletion. Investigate abandoned `.building-*` directories after an interrupted run. No repair is automatic.

| Exit | Meaning | Action |
| --- | --- | --- |
| 0 | Checks passed | Confirm the application health endpoint independently. |
| 1 | Operational warning | Inspect the alert names on stderr. Review pending work over a minute late, malformed histories, missing cooperative data or spend at the cap and above. Spend at 90% of the cap is only a line on stderr, with exit 0. |
| 2 | Check could not complete | Inspect storage, free space, ownership, SQLite integrity, arguments and the migration marker. Preserve existing files for review. |

Overdue counts exclude paused and practice work. An active server can still be unavailable to callers when storage checks pass. Monitor the app and provider separately. No receipt or budget is inferred from a successful backup.

## Schedule with systemd

On the standard two-service installation, run `sudo bash deploy/enable-maintenance.sh` from a reviewed release. This installs both timers, reads the integer daily caps and runs both checks. Rerun after a cap change. A `TRUNK_WEB_DAY_LIMITS` for one day is read from `.env` at each run. Inspect `systemctl list-timers '*-maintenance.timer'` and the corresponding service journals. Every alert except `spend-warning` returns a failing service status, and the timer continues checking.

For the web installation, create a oneshot service and matching timer. Repeat for the phone installation with the corresponding user, working directory, writable path and spend limit. Only the non-secret limits are needed. Route failed units to the operator's existing monitoring system. This tool writes warnings to the journal and never sends notifications itself.

```ini
# trunk-call-web-maintenance.service
[Unit]
Description=Trunk Call web storage checks and daily recovery snapshot

[Service]
Type=oneshot
User=trunkweb
WorkingDirectory=/opt/trunk-call-web
Environment=DAILY_RUPEES=0
UMask=0077
ExecStart=/usr/bin/node scripts/maintenance.ts run
NoNewPrivileges=true
PrivateTmp=true
PrivateNetwork=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/opt/trunk-call-web/data
TimeoutStartSec=120
```

```ini
# trunk-call-web-maintenance.timer
[Unit]
Description=Check Trunk Call web storage every ten minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=10min
RandomizedDelaySec=30

[Install]
WantedBy=timers.target
```

After installing both pairs in `/etc/systemd/system`, reload systemd, enable the timers and inspect the first run. Use one maintenance writer per service. Check failed units and alert delivery regularly. Ensure the source directory is writable only by its service user and administrators.

## What the snapshot contains

Each `data/recovery/YYYY-MM-DD/` contains the scheduler database, its migration marker, an optional cooperative database and a manifest of SHA-256 checksums. The owner-only draft is verified before publication. SQLite takes a consistent copy of each database separately. Changes between the copies are possible. Outstanding one-use desk passes are deleted and the cooperative image compacted. Scheduler history, caller data and cooperative account hashes remain sensitive. Encrypt the volume and restrict access to both the snapshot and any recovery drill. The hashes detect accidental changes. They cannot authenticate files against a compromised host.

These are local recovery points. Loss of the disk can destroy them. Keep any separately managed encrypted copies subject to the same access, deletion and retention controls. This tool does not copy configuration, logs, provider credentials, budgets, market imports or field observations. The daily snapshot may be nearly a day old. Never assume it reflects the latest caller consent or outbound reservations.

## Encrypted Windows copy

On a trusted Windows computer with Node.js, an existing verified SSH host entry and the deployment identity, run the following with the actual server and key path.

```powershell
powershell.exe -NoProfile -File deploy/private-vault.ps1 -Action Sync -Server ubuntu@HOST -KeyPath PATH_TO_KEY
powershell.exe -NoProfile -File deploy/private-vault.ps1 -Action Verify -Day YYYY-MM-DD
```

The separate Windows copy is under **%LOCALAPPDATA%\Trunk Call\Recovery**. A run fetches the current Indian date's already verified snapshots over the authenticated SSH session. The client protects each archive with Windows DPAPI for the signed-in user. The drill decrypts the file and checks the manifest, hashes and SQLite structure in a temporary private folder, then removes the temporary database copies. The script retains seven dates when both new copies verify. It requires the original Windows account and its protection keys. Keep access to that account secure. A lost profile can make the copies unusable.

For disaster recovery, use `-Action Extract -Service trunk-call-web -Day YYYY-MM-DD -Destination C:\private\new-web` or the corresponding phone service and a separate new folder. This places sensitive unencrypted files there. Follow the reconciliation process below before using any recovered queue. No live application is started. Never put the destination under the checkout. If scheduling sync, use an interactive task for this account. It can only run while the user is signed in, online and able to reach the SSH host. Check the latest success in `verified.txt` before relying on it.

## Rehearse recovery

Run the following as the owner of the selected snapshot. Replace the date with an existing verified date. The destination must be a newly created, empty, owner-only directory outside the installation. It stays private after verification.

```sh
umask 077
drill_dir=$(mktemp -d)
node scripts/maintenance.ts drill YYYY-MM-DD "$drill_dir"
```

The drill checks the original manifest and databases, copies to the empty directory without overwriting anything, then verifies the copies. It never opens them in a scheduler. Do not point a service or a provider at the drill. Remove the private drill directory under your data handling policy once reviewed.

**If recovery is actually needed**, stop the affected service and timer. Preserve the live database, any journal and the migration marker. Reconcile attempted calls against provider records, subsequent revocations, completed or cancelled tasks, dial reservations and current spending limits before authorising any replacement. Do not restart from a stale pre-dial snapshot. Reissue any required one-time passes only after verifying the member. Follow [the server recovery procedure](server.md#recovery), then verify application health and active counts before reopening calls.
