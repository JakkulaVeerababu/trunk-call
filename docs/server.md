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

It asks for the Sarvam key and the phone secret without showing them, gets an https address, tests itself, and prints the three addresses to put in Voice Agents.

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

Only the phone line is public. The web page stays closed, because anyone who found it could spend the credits.
