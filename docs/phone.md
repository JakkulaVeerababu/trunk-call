# Connecting a real phone number

Trunk Call works in a browser without any of this. With it, people can call from a keypad phone, hang up and be rung back, get their "call me when" news by phone, and be rung every day at a time they choose.

A **Sarvam Voice Agent** answers the phone. It listens and speaks, and nothing more. For every sentence it asks our server, and reads out our words. So a phone caller gets the same safety rules and the same proof checks as a browser caller.

```
phone ──► Voice Agent ──► POST /phone/turn ──► the operator (same code as the browser)
                     ◄── words to say ◄──
```

## 1. Before you start

- A phone number rented in the Voice Agents dashboard (Deploy → Phone Numbers). This needs KYC by the account owner.
- A public **https** address that leads to `PHONE_PORT` (8788), set as `PUBLIC_URL`. Only the phone line answers on that port. Do not make the main port public: anyone could then spend your credits. [A server that is always on](server.md) sets this up by itself.
- A long random `PHONE_SECRET` in `.env` protects the operator tools. The public demo receipt checks a short-lived code separately and never dials a phone.

### Invitation-only line

For a private demonstration, set `PHONE_ACCESS=invite` on the phone process and configure its invitation hashes as described in [server setup](server.md#invitations). Open `/invite.html`, enter an invitation and your own mobile number under the phone section, then dial the private line from that handset. Registration authorizes incoming caller ID for two hours. It does not place a call or verify ownership. Give the dial-in number only to invited participants.

The operator rejects unknown numbers before a lookup and skips automatic missed-call returns for them. The provider may already have picked up and billed the incoming call before it reaches our server. Browser invitations, caller registration and the four-digit viewing code have separate purposes. A viewing code never authorizes a paid call.

## 2. Create the agent

Name: `Trunk Call`. Allow all the languages you want to serve. First message: the greeting of your main language. Instructions:

> You are the voice of a telephone operator. You never answer a question yourself, because you do not know the answers.
> 1. Whenever the caller says something, call `ask_operator` with their exact words in their own language.
> 2. Read the `say` text aloud word for word. Do not add, shorten or translate it.
> 3. If `status` is `working`, call `wait_for_operator` at once, and repeat until it is not `working`. If `say` is empty, stay silent.
> 4. If `status` is `listening`, let the caller speak.
> 5. If `status` is `ended`, say goodbye and hang up.
> Never ask for a password, PIN, OTP, card or Aadhaar number.

## 3. Add two API tools

Both are `POST`, with the header `x-phone-secret: <PHONE_SECRET>` and the longest allowed waiting time (30 seconds).

| Tool | Address | Body |
| --- | --- | --- |
| `ask_operator` | `PUBLIC_URL/phone/turn` | `interaction_id` (Interaction ID), `caller` (User Identifier), `language` (current language), `words` (what the caller said) |
| `wait_for_operator` | `PUBLIC_URL/phone/wait` | `interaction_id` (Interaction ID) |

Both answer `{"say": "...", "status": "working" | "listening" | "ended"}`.

## 4. Add the webhook

Send the end-of-call webhook to `PUBLIC_URL/phone/ended` with the same header. It closes the line, marks a promised call as delivered, and rings back missed calls.

Calls that we place name this webhook too. Sarvam cannot send the header with those, so each one carries a signature made from `PHONE_SECRET` instead. Anything without the header or the signature is refused.

## 5. Let the server ring people

Ringing needs a Voice Agents key (Settings → API Key). It is not the same as `SARVAM_API_KEY`. On a server, this finds all the other settings by itself:

```sh
sudo trunk-call ring   # paste the key, the organisation ID and the workspace ID, one on each line, then Ctrl+D
```

From a Windows computer, `deploy\send-ring.ps1` asks for the same three values. Neither one places a call. Without these settings the operator never offers to ring anyone.

## Watch a call

When a caller says “watch code”, the operator reads out four digits. They open the call on the web page under `/watch`. [Enable the web page](server.md#the-web-page) first. The page asks this phone line for the live view at `PUBLIC_URL/phone/live` using that four-digit code. The callback receipt below uses a separate eight-digit code.

- A code belongs to one call and ends with it. Up to 20 people can watch one call.
- After 30 different wrong codes in ten minutes an address has to wait. After 120 from all addresses together, every address with a wrong try has to wait. Others can still watch. The code of a call that just ended does not count.
- Watchers see the public question, the website, the steps, the checked answer and its proof. They never see what was said on the phone, the caller’s number, a form, a reminder, a lookup with a long number in it, or what a farmer pays and earns in a market comparison.
- Sarvam Prism reads the question and the caller’s words before watchers see anything of a lookup, and again when the caller adds something. It also gets what they said earlier in the call. This usually costs less than one paisa. One private word, such as a name or an illness, hides the whole lookup. So does a check without an answer. `npm run eval:private` tests this check.
- “Stop watching” works the moment it is heard, also while the operator is busy, and clears the watchers’ screens.
- A lookup from before the code, or from while nobody could watch, is not shown afterwards. Only the one that is running when the first code is given can be seen.

## If something is wrong

The server prints one line for each request from the phone, without what was said or who called.

| What happens | Likely reason |
| --- | --- |
| The call connects, but there is silence | Check the agent's text to speech model. Voice Agents stopped supporting Bulbul v3 on 30 November 2026, so choose v4. |
| The agent speaks, but knows nothing | The secret is wrong. The server prints `refused:` and what kind of wrong value came. |
| "The number does not exist" | Dial a landline number with its 0 or +91 in front. |

## Limits

- Only Indian mobile numbers are rung, and only the number that made the request.
- A missed call is returned at most once an hour for each number. The agent picks up at once, so a "missed" call may last a few seconds, and the caller's own network decides whether that costs them anything.
- Price and weather news rings between 7 in the morning and 9 at night. Reminders and daily calls ring at the time the caller chose.
- A phone rings at most 3 times for the same news, 20 minutes apart.
- Each caller can have 2 daily calls. They last 30 days, and stop early after 3 days in a row without an answer.
- A daily call that would be more than 2 hours late is skipped. If no answer can be proved that day, the call says so.
- The server places at most `MAX_RINGS_PER_DAY` calls a day (40).

## Try it without a phone

```sh
curl -X POST localhost:8787/phone/turn -H "x-phone-secret: $PHONE_SECRET" -H "content-type: application/json" \
  -d '{"interaction_id":"1","caller":"+919000000000","language":"Hindi","words":"गोंडल में प्याज का भाव क्या है?"}'
```

## One-time callback demonstration

Ask the voice agent to forward each utterance verbatim with the provider's caller ID and stable interaction ID. If the caller interrupts while a lookup is working, send the new words to `/phone/turn`. Do not answer consent questions for the caller.

1. Call from your own Indian mobile and say “Callback demo”. Confirm only after hearing the offer. Say “no” to decline.
2. The operator schedules one attempt for that same incoming number, reads an eight-digit code and ends the turn. Hang up. Visit `/showcase.html#handset` to check progress. Never publish the code.
3. Say “received”, “అందింది” or “मिल गया” during the return call. Hang up and check the receipt. A connected call and a spoken acknowledgment appear as distinct outcomes.
4. The receipt expires after 15 minutes or when the phone service restarts. The callback is subject to available credits, the connected voice agent, caller ID and the delivery window. A provider timeout does not trigger another attempt.

The code is held temporarily in memory. The website accepts only a code for receipt lookup. It never takes a destination number to dial. A browser reminder is a separate, free experiment.

The server checks the signed callback metadata and matches the [Sarvam outbound report](https://docs.sarvam.ai/api-reference/instant-outbound/webhook-payload) against the saved attempt ID when available. A busy or unanswered line closes the demo. A delayed report can still update the receipt. Acknowledgment requires a connected result plus an explicit response in the caller’s transcript or the matching interaction. A separate call from the same number cannot complete the demo.
