# Connecting a real phone number

Trunk Call works in a browser without any of this. With it, people can call from a keypad phone, hang up and be rung back, get their "call me when" news by phone, and be rung every day at a time they choose.

A **Sarvam Voice Agent** answers the phone. It listens and speaks, and nothing more. For every sentence it asks our server, and reads out our words. So a phone caller gets the same safety rules and the same proof checks as a browser caller.

```
phone ──► Voice Agent ──► POST /phone/turn ──► the operator (same code as the browser)
                     ◄── words to say ◄──
```

**On this page:** [set it up](#1-before-you-start) · [try it without a phone](#try-it-without-a-phone) · [fix a problem](#if-something-is-wrong) · [limits](#limits) · what callers can say: [private tasks](#private-tasks-on-a-shared-phone), [save a comparison](#resume-a-market-comparison), [watch a call](#watch-a-call), [price alerts](#when-a-price-falls)

## 1. Before you start

- A phone number rented in the Voice Agents dashboard (Deploy → Phone Numbers). This needs KYC by the account owner.
- A public **https** address that leads to `PHONE_PORT` (8788), set as `PUBLIC_URL`. Only the phone line answers on that port. Do not make the main port public: anyone could then spend your credits. [A server that is always on](server.md) sets this up by itself.
- `PHONE_PORT=8788` in `.env`. The line is commented out in the example.
- A `PHONE_SECRET` of 40 to 64 letters and digits in `.env`. This command makes one: `node -e "console.log(require('node:crypto').randomBytes(24).toString('hex'))"`. It protects the operator tools. The public demo receipt checks a short-lived code separately and never dials a phone.

### Invitation-only line

For a private demonstration, set `PHONE_ACCESS=invite` on the phone process and configure its invitation hashes as described in [server setup](server.md#invitations). Open `/invite.html`, enter an invitation and your own mobile number under the phone section, then dial the private line from that handset. Registration authorizes incoming caller ID for two hours. It does not place a call or verify ownership. Give the dial-in number only to invited participants.

The operator rejects unknown numbers before a lookup and skips automatic missed-call returns for them. The provider may already have picked up and billed the incoming call before it reaches our server. Browser invitations, caller registration and the four-digit viewing code have separate purposes. A viewing code never authorizes a paid call.

## 2. Create the agent

The quickest way is to paste [this message](genie-message.md) into Genie, the assistant in Sarvam Voice Agents that builds an agent for you. It makes the agent, both tools and the webhook. To do it by hand, continue here.

Name: `Trunk Call`. Allow all the languages you want to serve. First message: the greeting of your main language. Instructions:

> You are the voice of a telephone operator. You never answer a question yourself, because you do not know the answers.
> 1. For each complete utterance, call `ask_operator` once with the exact words in the original language. Keep mixed-language words, names, times, units and corrections. Wait for the rest of a sentence before sending it. If they say “hang up and call me later”, send the entire request.
> 2. Read the `say` text aloud word for word. Do not add, shorten or translate it.
> 3. If `status` is `working`, call `wait_for_operator` at once, and repeat until it is not `working`. If `say` is empty, stay silent.
> 4. If `status` is `listening`, let the caller speak.
> 5. If `status` is `ended`, finish reading `say` and hang up. Never announce a callback before the operator confirms it.
> Speak every `say` text in full before you do anything else, also when `status` is `working`, because an answer can come while the operator still works on another question. If `say` is empty, say nothing and never make up an answer.
> Never ask for a password, PIN, OTP, card or Aadhaar number.

## 3. Add two API tools

Both are `POST`, with the header `x-phone-secret: <PHONE_SECRET>` and the longest allowed waiting time (30 seconds).

| Tool | Address | Body |
| --- | --- | --- |
| `ask_operator` | `PUBLIC_URL/phone/turn` | `interaction_id` (Interaction ID), `caller` (User Identifier), `language` (current language), `words` (what the caller said) |
| `wait_for_operator` | `PUBLIC_URL/phone/wait` | `interaction_id` (Interaction ID) |

Both answer `{"say": "...", "status": "working" | "listening" | "ended"}`.

## 4. Add the webhook

Send the end-of-call webhook to `PUBLIC_URL/phone/ended` with the same header. It closes the line, updates delivery and checks any single-use return permission.

Calls that we place name this webhook too. Sarvam cannot send the header with those, so each one carries a signature made from `PHONE_SECRET` instead. Anything without the header or the signature is refused.

## 5. Let the server ring people

Ringing needs a Voice Agents key (Settings → API Key). It is not the same as `SARVAM_API_KEY`. On a server, this finds all the other settings by itself:

```sh
sudo trunk-call ring   # paste the key, the organisation ID and the workspace ID, one on each line, then Ctrl+D
```

From a Windows computer, `deploy\send-ring.ps1` asks for the same three values. Neither one places a call. Without these settings the operator never offers to ring anyone.

## Try it without a phone

Both commands ask one real question, so they use Sarvam credits.

```sh
npm run try:phone -- "गोंडल में प्याज का भाव क्या है?" Hindi
```

Or send the request yourself, while the server runs:

```sh
set -a; . ./.env; set +a
curl -X POST localhost:8787/phone/turn -H "x-phone-secret: $PHONE_SECRET" -H "content-type: application/json" \
  -d '{"interaction_id":"1","caller":"+919000000000","language":"Hindi","words":"गोंडल में प्याज का भाव क्या है?"}'
```

## If something is wrong

The server prints one line for each request from the phone, without what was said or who called.

| What happens | Likely reason |
| --- | --- |
| The call connects, but there is silence | Check the agent's text to speech model. Voice Agents stopped supporting Bulbul v3 on 30 November 2026, so choose v4. |
| The agent speaks, but knows nothing | The secret is wrong. The server prints `refused:` and what kind of wrong value came. |
| The agent says that it does not know, and the server prints `/phone/turn call listening 0 ms` | The call ID is empty. In both tools, `interaction_id` must be the built-in **Interaction ID**. Delete any agent variable with the name `interaction_id`, because it hides the built-in one, then choose the value again and save both tools. |
| The call ends right after the first words | Only `ask_operator` sends the real call ID. Do the same in `wait_for_operator`. |
| The server never prints `/phone/ended` | The webhook is not attached to the inbound deployment of the number. |
| "The number does not exist" | Dial a landline number with its 0 or +91 in front. |

## Limits

- Each live operator session has an estimated ₹15 API budget (`PHONE_CALL_RUPEES`). The daily API spending cap is off by default. Voice Agents reports final duration and telephony charges after the call, so the estimate cannot guarantee the final invoice.

- Only Indian mobile numbers are rung, and only the number that made the request.
- A silent call by itself never grants permission for a return. See [one-use sponsored returns](#one-use-sponsored-returns). An incoming call may still incur normal network charges.
- Price and weather news rings between 7 in the morning and 9 at night. Reminders and daily calls ring at the time the caller chose.
- A phone rings at most 3 times for the same news, 20 minutes apart. Pickup price alerts, morning briefs and “Not yet” reminders ring once only.
- Each caller can have 5 waiting tasks.
- Each caller can have 2 daily calls. They last 30 days, and stop early after 3 days in a row without an answer.
- A daily call that would be more than 2 hours late is skipped. If no answer can be proved that day, the call says so.
- The server places at most `MAX_RINGS_PER_DAY` calls a day (40).

## One-use sponsored returns

The team can cover a return attempt using the existing phone allowance. Enable it only on the phone server with `SPONSORED_MISSED_CALLS=1`. The defaults are three attempts across the service each Indian day and one per caller, with at least an hour between returns even across midnight. The overall dial and credit limits still apply. Normal carrier charges can apply.

1. On a fresh call say **“Enable missed call returns”**, **“మిస్డ్ కాల్ ఆన్ చేయి”** or **“मिस्ड कॉल चालू करो”**.
2. Listen to the offer. To agree to a single attempt say **“Yes, once”**, **“అవును ఒక్కసారి”** or **“हाँ एक बार”**. Hang up after the confirmation. If the provider cannot verify both turns on the original call, the permission is discarded.
3. Within 15 minutes, call the same line from the same number. After the operator answers, hang up silently in under 12 seconds. This requires a separate connected inbound call with a provider transcript containing only the agent. An unanswered ring or missing transcript cannot qualify. A fresh spoken request cancels that permission. You can also say **“Cancel missed call returns”**.

Both calls must be identifiable on the same deployment. The [inbound report](https://docs.sarvam.ai/api-reference/deployments/webhooks/webhook-payload) must show the second call began after consent was verified. Missing or inconsistent times on that call prevent a return. The service checks capacity before offering a return and reserves the attempt before dialing. No retries follow a failed attempt. Restarting clears pending permissions. Daily reservations use keyed identifiers in a separate local SQLite file. Provider records are subject to the voice account's retention settings.

## Private tasks on a shared phone

For family messages, use the separate [Connect pilot](connect.md). Its one-use member code and inbox are independent of the task code below. A normal callback cannot deliver a message to another number.

Say **“Start private tasks”** as your first request on a new call. Listen privately and keep the eight digits. Then ask for a reminder, a background answer or a market alert as usual. Confirm the task when asked. This code covers the tasks you create **during this call** and expires after 31 days. Earlier tasks and ordinary calls keep their existing behavior.

A private callback opens with a generic greeting. When you are alone, say **“Task code”** followed by the eight digits. If you miss the call, dial from the same mobile and say **“I missed your call.”** The operator asks for the code and can read the latest available result with its time. A stored comparison older than five minutes requires a fresh lookup. Replaying a result does not request another call.

| Request | English | తెలుగు | हिन्दी |
| --- | --- | --- | --- |
| Begin a new group | Start private tasks | ప్రైవేట్ పనులు | निजी काम |
| Open saved tasks | My tasks | నా పనులు | मेरे काम |
| Recover a result | I missed your call | మీ కాల్ మిస్ అయ్యాను | आपका कॉल छूट गया |
| Check a task | Status 1 | స్థితి 1 | स्थिति 1 |
| Hear it again | Replay 1 | మళ్ళీ 1 | दोहराओ 1 |
| Move a reminder | Move 1 tomorrow at 9 AM | మార్చు 1 రేపు ఉదయం 9 గంటలకు | बदलो 1 कल सुबह 9 बजे |
| Change the minimum net advantage in rupees | Target 1 800 | లక్ష్యం 1 800 | लक्ष्य 1 800 |
| Cancel an active task | Cancel 1 | రద్దు 1 | रद्द 1 |
| Confirm completion after delivery | Done 1 | పూర్తి 1 | पूरा 1 |
| Remove a closed task from the scheduler | Forget 1 | తొలగించు 1 | हटाओ 1 |
| Leave the menu | Exit | ఆపు | बंद करो |

Use the number read out in the menu. Changes require confirmation on the next turn within 30 seconds. Say **“Confirm”**, **“అవును”** or **“हाँ”** after checking the details. Moving applies to pending one-time reminders today or tomorrow in India time, before any attempt or deadline. Changing a target applies to a waiting market comparison and leaves its costs, deadline and final update choice unchanged. The operator can decline a change while a check is running.

Keep this code out of the browser receipt box. The phone service stores a keyed digest alongside the task and mobile number. It checks both the code and caller ID, limits failed attempts to five per mobile in 15 minutes, and ends menu access after two minutes or hang-up. Attempt counts are held in memory. Restarting the service clears those counts. Changing `PHONE_SECRET` invalidates previous codes. A code expires even if the caller loses it. Tasks and saved results can expire sooner, including the previous result when a daily task rolls over.

Speak only the Trunk Call task code. Never give a bank PIN or one-time password. Anyone with the phone and code may hear these tasks. Voice Agents handles the audio and may retain transcripts. A task code cannot protect against someone listening in or reviewing provider records. Use this feature only where you can speak privately.

## Resume a market comparison

After giving the load and both markets, say **“Save my comparison”**, **“పోలిక దాచండి”** or **“तुलना सहेजें”**. Call back on the same mobile within ten minutes. Say **“Resume comparison”**, **“పోలిక కొనసాగించండి”** or **“तुलना जारी रखो”** and give the eight digits in private. Use only the comparison code. Never share a bank code. Trunk Call retrieves the inputs once, opens the market pages again and checks the current prices. Confirm any subsequent pickup or callback separately.

Saving replaces an earlier draft on the same mobile. A restart, expiry, five failed attempts or **“Forget my comparison”** removes it. Private tasks use their own access procedure. The comparison code cannot unlock a task. If a call drops before you save the comparison you will need to give the inputs again.

## Watch a call

When a caller says “watch code”, the operator reads out four digits. They open the call on the web page under `/watch`. [Enable the web page](server.md#the-web-page) first. The page asks this phone line for the live view at `PUBLIC_URL/phone/live` using that four-digit code. The callback receipt below uses a separate eight-digit code.

- A code belongs to one call and ends with it. Up to 20 people can watch one call.
- After 30 different wrong codes in ten minutes an address has to wait. After 120 from all addresses together, every address with a wrong try has to wait. Others can still watch. The code of a call that just ended does not count.
- Watchers see the public question, the website, the steps, the checked answer and its proof. They never see what was said on the phone, the caller’s number, a form, a reminder, a lookup with a long number in it, or what a farmer pays and earns in a market comparison.
- Sarvam Prism reads the question and the caller’s words before watchers see anything of a lookup, and again when the caller adds something. It also gets what they said earlier in the call. This usually costs less than one paisa. One private word, such as a name or an illness, hides the whole lookup. So does a check without an answer. `npm run eval:private` tests this check.
- “Stop watching” works the moment it is heard, also while the operator is busy, and clears the watchers’ screens.
- A lookup from before the code, or from while nobody could watch, is not shown afterwards. Only the one that is running when the first code is given can be seen.

## When a price falls

After the price of something sold in shops, the operator asks below which price it should ring. The alert holds the exact model. Code compares the full price with the limit, and leaves out monthly instalments, old prices and discounts. If it is not certain, it waits for the next check. It checks for 14 days.

## One-time callback demonstration

Ask the voice agent to forward each utterance verbatim with the provider's caller ID and stable interaction ID. If the caller interrupts while a lookup is working, send the new words to `/phone/turn`. Do not answer consent questions for the caller.

1. Call from your own Indian mobile and say “Callback demo”. Confirm only after hearing the offer. Say “no” to decline.
2. The operator schedules one attempt for that same incoming number, reads an eight-digit code and ends the turn. Hang up. Visit `/showcase.html#handset` to check progress. Never publish the code.
3. Say “received”, “అందింది” or “मिल गया” during the return call. You can say hello, ask who is calling or ask to hear it again first. Hang up and check the receipt. A connected call and a spoken acknowledgment appear as distinct outcomes.
4. The receipt expires after 15 minutes or when the phone service restarts. The callback is subject to available credits, the connected voice agent, caller ID and the delivery window. A provider timeout does not trigger another attempt.

The code is held temporarily in memory. The website accepts only a code for receipt lookup. It never takes a destination number to dial. A browser reminder is a separate, free experiment.

The server checks the signed callback metadata and matches the [Sarvam outbound report](https://docs.sarvam.ai/api-reference/instant-outbound/webhook-payload) against the saved attempt ID when available. A busy or unanswered line closes the demo. A delayed report can still update the receipt. Acknowledgment requires a connected result plus an explicit response in the caller’s transcript or the matching interaction. A separate call from the same number cannot complete the demo.

## When a caller pauses in the middle of a sentence

People stop to think. The voice agent then sends the first half of the sentence, and a second or two later the whole sentence again. It drops our reply to the first half, so nobody hears it. We measured this on our own calls, and [the rules](../src/turn-taking.ts) follow from it:

- A longer reading can replace an incomplete request. A confirmed reminder stays scheduled until the caller changes or cancels it. Repeating the same callback minute does not add another dial.
- An answer that nobody can have heard yet is given again. An answer that the voice agent did not read out is repeated once.
- While a website is open or a question waits, words wait two seconds for the rest of their sentence. A yes, a no, a stop or “call me back” waits three, because 20 of the 21 cut sentences in our calls came whole within 2.6 seconds. If the rest still comes too late, the operator says that it has already gone ahead.
- When a caller asks two things at once, the first answer waits up to 12 seconds for the second, and both come in one reply. The voice agent often leaves out what it gets while the operator is still working.
- “I am still checking” is rare, because each of these lines costs one more request.
- “Okay” and “hello?” do not start a new question. “Call me back when you have the answer” is understood in the caller’s own words, and a callback is never promised unless it is saved.
- One misheard word does not change the language of the call. A full sentence, or the name of the language, does.

[The tests](../test/turn-taking.test.ts) replay these calls with invented names.

## Numbers

The voice agent reads our words aloud, but it turns digits into words by itself. In a real call it said 59,999 for a price of 69,999. So [our server writes every number in words](../src/numbers-aloud.ts) before the voice agent gets it: prices, times, dates, codes and phone numbers in Telugu, Hindi and English. In the other eight languages nobody has checked all number words yet. There, long prices are split into crore, lakh and thousand, as in “69 ஆயிரம் 999”, so the voice never has more than three digits to count. The call record and the web page always show digits.

## Check a voice account change

Run these commands from the phone installation with its own environment file. The second command also requests a 24-hour summary.

```sh
npm run check:voice
npm run check:voice -- --metrics
```

The check only reads settings and optional analytics. It checks for one active inbound or two-way deployment, the expected agent version, connection and line, and the end-of-call webhook URL and secret header name. It cannot verify a masked secret, the spoken prompt, or the audio path. A successful check never places a call. Exit codes are 0 for a match, 1 for a mismatch, 2 for invalid configuration and 3 when a required provider read fails.

Analytics covers up to 100 attempts. Only non-debug attempts on the deployed version count. Latency percentiles use provider-reported averages per connected call. No samples means there is no estimate. If optional analytics is unavailable, configuration checks still stand. Keep transcripts, keys and phone numbers out of issues.

For a release, run `npm run verify` locally, then check each installation with `node scripts/schedule-check.ts`. Wait for active calls, imminent dials and ringing tasks to clear before restarting. Verify both services and the voice account again afterwards.

## Understanding a scheduled return call

A request to talk at a given time gets a single dial attempt. On connection the operator asks how it can help. A reminder with a task, such as submitting a form, can ask about completion. For a recurring call the caller must explicitly request a daily schedule. If that check fails, the operator asks for the full request again.

A one-time search stops after two unsuccessful checks, including checks interrupted by the time or cost limit. In that case there may be no call. The schedule keeps the reason for stopping. This limit is separate from the daily service budget. Use `node scripts/schedule-check.ts` to check queue counts without printing caller information.

## Measuring a response

For a real check, use the configured phone line and ask **“When does Godavari Express leave Visakhapatnam?”** Start a stopwatch at the last word. Note the first sound, the first useful answer and whether it was correct. Include missing and slow responses. The [callback exercise](https://13-234-200-110.sslip.io/showcase.html#handset) uses a stored sample, which cannot measure live lookup time.

On the server, read `sudo cat /opt/trunk-call/data/phone-latency.json` after waiting two seconds. The report covers the current process lifetime and resets on restart. The phone service measures from receipt of a recognized operator turn through a returned answer, including any wait polls. It distinguishes progress, clarification, failed replies, interruptions, empty polls, first evidence and successful replies. The per-source figures cover lookup attempts. Watch for long silence and low completion alongside timing percentiles.

Counters cover this run and each percentile uses at most 256 recent observations. The snapshot contains aggregates only. It cannot identify a caller or measure carrier delay, recognition before the server receives text, speech synthesis or the time someone actually hears the answer. Use the observer's stopwatch for that. Several simultaneous calls will be mixed in this report.

On the web keypad, first audio can include a progress message. Reply audio excludes those cues but can include a clarifying question. Evidence records the arrival of a source. None of those automatically establishes that the caller understood the answer. For an immediate repeat of the same checked train timetable or forecast, this call can reuse the original result for under one minute within the same India calendar day. The original source timestamp stays visible.
