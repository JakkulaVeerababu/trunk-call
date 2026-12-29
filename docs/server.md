# Keeping the phone line on, day and night

The phone line needs a computer that never sleeps. This puts it on a small Ubuntu server.

## 1. Create the server

On AWS EC2, in the Mumbai region: Ubuntu 24.04, 64-bit x86, 2 GB of memory (`t3.small`), 16 GB of disk, with ports 22, 80 and 443 open. Under **Advanced details → User data**, paste:

```sh
#!/bin/bash
curl -fsSL https://raw.githubusercontent.com/JakkulaVeerababu/trunk-call/main/deploy/setup.sh | bash > /var/log/trunk-call-setup.log 2>&1
```

It holds no keys. Give the server an Elastic IP before the next step, so its address never changes.

## 2. Enter the keys

Connect to the server and run:

```sh
sudo trunk-call keys
```

It asks for the Sarvam key and the phone secret (40 to 64 letters and digits, [how to make one](phone.md#1-before-you-start)) without showing them, gets an https address, tests itself, and prints the three addresses to put in Voice Agents.

If the keys are already in `.env` on a Windows computer, this sends them without any pasting:

```powershell
powershell -ExecutionPolicy Bypass -File deploy\send-keys.ps1 -Server <address> -KeyFile <ssh key>
```

Allow port 22 only from your own addresses. Some internet providers switch between several, so add each of them. `villageinfo.in` refuses cloud servers, so questions that need it may get no answer here.

## Later

| Command | What it does |
| --- | --- |
| `sudo trunk-call check` | Tests the line and prints the addresses |
| `sudo trunk-call update` | Installs the newest version from GitHub |
| `sudo trunk-call log` | Shows the latest requests, without what was said |

## The web page

At first only the phone line is public. `sudo trunk-call web on` also opens the web page at the same address, and `sudo trunk-call web off` closes it.

Visitors can make live calls, have a letter explained, watch the short film, try the market comparison, inspect saved results and schedule a browser reminder. Live calls spend your Sarvam credits, so the web service has its own user and its own limits.

- Web calls and phone operator sessions each have an estimated ₹15 API budget. The keypad shows estimated usage starting at ₹0.00 for each call. Standalone document readings keep a separate ₹3 ceiling. Speech, token and page usage can arrive after a request, and the phone provider reports charges after hang-up. Actual charges can exceed the estimate.
- Web calls and document readings share 25 new requests per IP address in a rolling hour. Two simultaneous calls are allowed, each up to four minutes. Answering a scheduled browser callback does not consume a new hourly slot.
- It cannot read the phone line's files, and it may use 1000 MB of memory at most.

Both services record spend without a daily cutoff by default (`DAILY_RUPEES=0`). Total charges can grow with every call. Set a positive daily amount on either service to opt into a cutoff at midnight India time. A dated `TRUNK_WEB_DAY_LIMITS=YYYY-MM-DD,requestsPerIPPerHour,estimatedDailyRupees` setting can adjust the hourly quota, but its spending override only applies if a daily cap is enabled.

For an existing installation, set `WEB_CALL_RUPEES=15` in `/opt/trunk-call-web/.env`, `PHONE_CALL_RUPEES=15` in `/opt/trunk-call/.env` and `DAILY_RUPEES=0` in both. Restart when calls are idle and check the queues as described below. Refresh any installed maintenance timers using the [recovery guide](recovery.md). Existing custom amounts survive updates.

## Invitations

The web page and the phone line are open unless you lock them. To let only invited people make live calls, set `WEB_ACCESS=invite` in both `/opt/trunk-call/.env` and `/opt/trunk-call-web/.env`, and `PHONE_ACCESS=invite` in `/opt/trunk-call/.env`. Set them back to `open` to unlock. Stored codes stay in place for the next time. An empty list of codes keeps live use closed. For local development the example binds to localhost and leaves paid access open only to people who can reach that machine. Keep the internal ports private.

1. On your own computer generate one high-entropy invitation per reviewer. This command prints a private code and its digest. Run it in a private terminal and store the code securely.

   ```sh
   node --input-type=module -e "import {randomBytes,createHash} from 'node:crypto'; const code=randomBytes(24).toString('base64url'); console.log(code,createHash('sha256').update(code).digest('hex'))"
   ```

2. Put only the comma-separated hex digests in `WEB_INVITE_HASHES` in both `/opt/trunk-call/.env` and `/opt/trunk-call-web/.env`. Keep `WEB_SECURE_COOKIE=1` for HTTPS. Restart the services with `sudo systemctl restart trunk-call trunk-call-web`. The installer copies the phone service's digests when recreating the web service.
3. Share a code privately. The reviewer opens `/invite.html` to start a two-hour browser session. The separate phone form registers an incoming number for two hours. The phone process stores a digest in memory. Caller ID is supplied by the provider. The app cannot verify handset ownership.
4. To revoke a code, remove its digest from both files and restart both services. A restart ends every temporary session and phone pass. Codes remain reusable until removed. Browser sign-out revokes that browser session only. Previously requested callback jobs have their own lifecycle and must be cancelled separately.

With the lock on, `GET /api/info` should report `inviteRequired: true` and `ready: false` to an anonymous visitor. In an invited browser, verify `invited: true`, `ready: true` and the daily budget status before a real call. Keep invitation codes out of URLs, analytics, commit history and support screenshots.

## Scheduled task storage

Each service owns a separate `data/schedule.sqlite`. At first startup the server validates the previous `data/watches.json`, commits the queue and its revision, then retires the old file. It waits for storage before serving requests and persists phone reservations before sending a dial request. One writer per installation is supported. A stale writer or failed transaction pauses new calls. A missing database after migration or two conflicting queues requires operator review.

See [scheduled checks and recovery drills](recovery.md) for the per-installation monitor and seven days of verified local snapshots.

Run `node scripts/schedule-check.ts` from each installation as its service user. It prints counts only. Before restarting, wait for active calls and imminent telephone deliveries to finish. Verify both services, the counts and the website’s `/api/health` response after the update. Keep `/internal/*` blocked at the reverse proxy. A green health result means the queue loaded and has reported no write failure. It does not test Sarvam.

The scheduler permits two background searches at once. Each receives an isolated ₹3 estimated spending limit and a 170-second cancellation signal. A timed-out check backs off for five minutes or until an earlier agreed final check. Voice Agent telephony, provider-side charges and post-response token counts can fall outside this estimate.

### Recovery

Stop the affected service first. Keep a restricted backup of the current database, marker and any journal. Prefer a storage-compatible release. If a legacy release is essential, check pending tasks before running `node scripts/schedule-check.ts --export-stopped` as the service user while stopped. It refuses to overwrite a file or export a pending morning brief or ringing task. Resolve those tasks first. The export contains private data. Archive the database and `schedule.migrated` marker together outside the active directory before starting the older release. Reconcile any in-flight dials with the provider. Import only the latest queue when moving forward again. Never restore a pre-dial snapshot over newer reservations.
