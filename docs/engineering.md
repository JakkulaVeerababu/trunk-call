# Building and operating Trunk Call

[All guides](README.md) · [Project and quickstart](../README.md#run-it-yourself) · [Phone setup](phone.md) · [Server operations](server.md) · [Field tests](field-tests.md)

## Caller controls

### Watch a phone call live

With the caller’s permission, another person can watch the lookup on a separate screen. During a phone call, say **“watch code”** in any of the 11 languages. The operator reads out four digits. Anyone who types them on the [Watch a call](https://13-234-200-110.sslip.io/watch) page sees the real browser at work: the question, the website, each step, each permission check, the checked answer and its proof.

[Watchers never get the caller’s own words](../src/viewing.ts), and not the operator’s free speech either, because both can hold more than the question. Sarvam Prism reads everything the caller says for a lookup before watchers see anything of it. One private word, such as a name or an illness, hides the whole lookup, and so does any doubt. Forms and reminders are never shown. Nobody can watch before the caller asks for a code, the code ends with the call, and wrong tries are limited. “Stop watching” works the moment it is heard, and clears the watchers’ screens.

### Try the callback in one minute

On the [public keypad](https://13-234-200-110.sslip.io/keypad.html#tasks) or a [local instance](../README.md#run-it-yourself), select **My tasks → Ring me in 1 min**. Leave the tab open. You can reload it while you wait. When the keypad rings, select **Answer** and check that the task says **Delivered**. Select **Snooze** to try again or **Mark done** to move the task into **History**. The timeline shows the scheduled time, attempts and acknowledgment. The demo uses the server scheduler and a browser chime. It requires no API key, microphone or phone number.

### From a question to a decision

| Experience | What to try | What the operator checks |
| --- | --- | --- |
| [Compare mandis](../src/operator/markets.ts) | Enter a crop, weight and 2–4 destinations. Include each trip cost and commission, even when zero. | Matches variety, grade, unit and a common market day within three days. Uses the modal price to estimate proceeds after those two charges. If a quote is missing, it declines to rank the markets. |
| [Plan a train trip](../src/operator/journey.ts) | Ask for a reminder 45 minutes before boarding, or a call if a numbered train is more than 30 minutes late. | Verifies the station, direction, running day and scheduled departure. Delay alerts require the date the train started and a reported delay for that service. |
| [Read my letter](../src/letter.ts) | Use a fictional notice. Check the printed date, tick the quoted requirements and choose a reminder time. | Requires a matching date excerpt to schedule the reminder. The saved reminder uses neutral wording. Verify exact hours on the original paper. |
| [Preferences](../public/desk.js) | Save a preferred language, village, district, state, market or station on a personal browser. | The call receives optional place hints. A spoken choice takes precedence. You can edit or forget preferences. Leave this off on a shared device. |
| [Check the answer](../src/evidence.ts) | Open the evidence below the answer or a callback timeline. | Shows source excerpts and time checked. **Verified** means the page checks passed. **Estimate**, **Older information** and **Limited evidence** explain uncertainty. |
| [Correct the operator](../src/call.ts) | Interrupt or say “Actually, I meant Guntur” during a lookup. | Stops stale audio and cancels a superseded lookup on recognized correction phrases. The [microphone](../public/mic-worklet.js) filters low-frequency rumble. |

Market and train forms prepare an editable request. Select **Say it** to send it on a live call.

**Keep the conversation going.** After a successful market comparison, try “Change my load to 800 kilograms.” You can also [revise a market’s transport cost or commission](../src/operator/market-turn.ts). Then ask “Call me when the best net proceeds for this load exceed ₹15,000.” Confirm the readback to save a one-time alert. The [scheduler](../src/watch.ts) rechecks comparable quotes for the same grade and applies your charges for up to 14 days. The threshold applies to the whole load.

## Local development

### Enable live requests

1. Copy [`.env.example`](../.env.example) to `.env` using `cp .env.example .env` in Bash or `Copy-Item .env.example .env` in PowerShell.
2. Set `SARVAM_API_KEY` to your [Sarvam API key](https://indus.sarvam.ai/key-management). The browser works without phone credentials.
3. Restart `npm start` and choose a question under **Try asking**.

> [!IMPORTANT]
> Live requests spend credits. The first general web search can create and deploy a `trunk-call-scout` agent in your Sarvam account. Keep your key private. Local development allows live access by default. Before exposing the app, follow the [server guide](server.md) to choose who may call, set the daily limit and restrict access to port `8787`.

<details>
<summary><strong>Use an existing Chrome or Chromium installation</strong></summary>

Skip `npm run setup` and set `BROWSER_PATH` in `.env` to the browser executable. Also set it in your shell for `npm test`, `npm run test:callback` and `npm run eval:places`, which skip `.env`.

</details>

## How it works

A web call and a phone call reach the same [TypeScript operator](../src/call.ts). It asks follow-up questions, chooses a task and decides when it needs a website. For web lookups, it opens Chromium through [Playwright](../src/operator/browser.ts).

```mermaid
flowchart TD
    W["Web keypad"] --> C["Sarvam 105B"]
    P["Voice Agents"] --> C
    C --> B["Playwright"]
    T["Scheduled lookup"] --> B
    B -->|Action| G["Check permission"]
    G -->|Allow| B
    G -->|Deny| X["Stop the action"]
    B -->|Quotes| Q["Check the source"]
    Q -->|Retry| B
    Q -->|Pass| R["Check wording and speak"]
    classDef operator fill:#ffcb05,stroke:#0c2856,color:#0c2856
    classDef answer fill:#0c2856,stroke:#ffcb05,color:#ffffff
    class C operator
    class R answer
```

### Why the operator checks twice

In the [recorded tomato lookup](https://github.com/JakkulaVeerababu/trunk-call/blob/3385f0712b79916b7a6a350037c7681ff3441ade/public/report.json#L2225-L2245), the Department of Consumer Affairs listed **₹30.48 per kg** for retail and **₹2,327.61 per quintal** for wholesale. Both numbers appeared on the page. Swapping their units would have changed the answer.

1. **Check the source.** [Page checks](../src/operator/proof.ts) match quotes to the page, check numbers and reject suspicious instructions. Prism examines the surrounding context. If Prism is unavailable, local checks can still pass with `support: null`.
2. **Check the spoken answer.** A [plain comparison](../src/operator/numbers.ts) first finds any number in digits that is not in the checked answer. [Wording checks](../src/operator/spoken.ts) then look for changes to the item, unit, place or date, and for added facts. If two attempts fail, the operator falls back to [translating the checked answer](../src/wording.ts).

<details>
<summary><strong>How the operator finds a village and chooses a source</strong></summary>

The operator [transliterates Indian scripts](../src/operator/letters.ts) so దొమ్మేరు becomes `dommeru`. It [compares names with post office records](../src/operator/placenames.ts) and uses the district and state to narrow the matches. If it has to choose a similar-sounding name, it tells the caller which place it used.

| Question | Where the search starts |
| --- | --- |
| Crop and vegetable prices | Mandi Bhav India, Vegetable Market Price, VFPCK Kerala, Department of Consumer Affairs |
| Rain and forecasts | Yr, India Meteorological Department |
| Trains | etrain.info, Indian Railways |
| The hackathon leaderboard | Sarvam’s [public contest page](../src/operator/leaderboard.ts) for ranks, people or team names |
| PIN codes and village details | Postal PIN Code, VillageInfo |
| Places and government hospitals | OpenStreetMap and [hospital matching](../src/operator/hospitals.ts) |
| Other questions | [Sarvam Managed Agents](../src/sarvam/scout.ts) finds candidate pages for the operator to open. |

For a [market price](../src/operator/prices.ts), the search starts with the local mandi, then broadens to the district and a state estimate. The [navigator](../src/operator/navigator.ts) initially rejects dated prices older than ten days. After a stale result it can accept one up to 30 days old. Check the date and location before using the quote.

For a general question, up to four candidate pages [open side by side](../src/operator/together.ts) and one reading covers all of them. Long pages are [cut to the lines that speak about the question](../src/operator/excerpt.ts), and Wikipedia’s own search adds one article. A forecast for a village that Yr does not list by name uses its [position on the map](../src/operator/forecast.ts).

The operator can [remember a useful URL](../src/operator/routes.ts) and reread it on the next call. Its [navigation rules](../src/operator/web.ts) restrict private network addresses and detect sites that refuse automation.

[Browse the source list](../src/operator/sites.ts)

</details>

### When the operator asks permission

The [action checks](../src/operator/gate.ts) block fields identified as passwords, one-time codes, CAPTCHAs, payment details or identity numbers. When Prism flags a click or submission that could make a change or share personal details, the operator reads back the fields and asks for a clear yes. Hesitation or silence stops the action.

Direct submissions and filled personal fields trigger a readback even if the risk score is low. When Prism is unavailable, only narrowly recognized lookup clicks with no detected filled fields can proceed without confirmation. A refusal stops the attempt. The web app’s **Call record** shows those decisions.

<details>
<summary><strong>Where each Sarvam service fits</strong></summary>

| Step | Code and services |
| --- | --- |
| Listen and speak | [Saaras v4 and Bulbul v4 Flash](../src/sarvam/speech.ts) handle web audio. [Voice Agents](../src/phone.ts) handles phone audio. |
| Hold a conversation | [Sarvam 105B](../src/call.ts) asks follow-up questions and chooses the next task. Prism tells a correction or a second question from “I will wait” while a website is open. |
| Read a website | [Token Factory](../src/sarvam/see.ts) uses GLM 5.3 Flash with Gemma 4 as a fallback. |
| Assess a decision | [Prism](../src/sarvam/prism.ts) checks actions, consent, evidence and spoken wording. |
| Fill in or translate text | [Dictate](../src/sarvam/dictate.ts) turns speech into form values. [Mayura](../src/sarvam/text.ts) translates text. |
| Explain a letter | [Document AI](../src/sarvam/document.ts) extracts text for the [letter reader](../src/letter.ts). |
| Dub a saved replay | [Content Studio](../src/sarvam/dubbing.ts) produces additional language tracks. |

</details>

## Why an answer takes seconds

A caller hears silence while we look, so every step of a lookup was timed on real questions.

- The search agent has its first results after about two seconds and then thinks about their order for five more. [The first results](../src/sarvam/scout.ts) are used at once, and its own choice comes later if they do not help.
- The search also returns parts of each page. The model picks the answer from them while the pages still open. Then [the open page](../src/operator/navigator.ts) has to show the same words, or the answer is dropped. Something that changes, such as a price or a latest post, is only read from the open page.
- A page we chose ourselves is read as text. The picture of the page with all its buttons is only used when the text does not answer.
- Plain code reads what has a fixed form: a [forecast](../src/operator/forecast.ts), a [train between two cities](../src/operator/between.ts), a [vegetable price](../src/operator/prices.ts). It answers only questions that it fully understands and leaves every other one to the model.
- Websites that refuse automated visitors are left alone, and their place goes to another website.

## Connect a phone

The web keypad works on its own. To answer calls from a telephone, follow the [phone setup guide](phone.md) and configure a number in Sarvam Voice Agents.

1. Set `PHONE_PORT=8788`, a random `PHONE_SECRET` of 40 to 64 letters and digits and your HTTPS `PUBLIC_URL` in `.env`.
2. Route that HTTPS address to `127.0.0.1:8788`. Keep the web app on port `8787` private.
3. Configure the [agent instructions](genie-message.md), tools and end-of-call webhook. For outbound calls, add the `VOICE_*` credentials.

With the server running, test a conversation from a second terminal. This uses credits and exercises the phone endpoints without dialing a number.

```bash
npm run try:phone -- "What time does the Charminar Express leave Hyderabad?" English
```

### What happens after you hang up?

Keep the server running. The [exchange](../src/exchange.ts) rings the original browser when the page is open. Phone callbacks go to the Indian mobile number that made the request.

| Request | Callback behaviour |
| --- | --- |
| Finish a slow lookup | Accept the callback offer and wait for confirmation before hanging up. The operator restarts the public lookup in the background. Hanging up by itself does not authorize this. Forms, letters and lookups awaiting personal input stay on the call. |
| Watch a price or forecast | The [scheduler](../src/watch.ts) normally checks every three hours for up to 14 days. Phone alerts for these conditions ring between 7 am and 9 pm IST. |
| Call every morning | Daily lookups and reminders can run for up to 30 days. |
| Watch a train | Checks reported delays every 15 minutes when the service is available. Stops four days after the origin date. Check the current status yourself before travelling. |

Answering a one-time callback records delivery. Only an explicit acknowledgment marks it complete. Say **“Done”** or select **Mark done**. **“Not yet”** requests one more reminder in 15 minutes. Manual snooze supports 5 minutes to 24 hours. Both options share a limit of two postponements and respect the original deadline. Each postponement allows one new ring. Silence after delivery schedules nothing. Browser users can cancel a pending callback or forget a finished one. The separate handset demonstration always permits just one attempt.

In the first live Telugu phone test on 25 December 2026, answers took about 15–21 seconds after the request reached the server. Missed-call returns still need testing on a real handset.

[Phone integration](../src/phone.ts) · [Always-on server guide](server.md)

## Tests and evaluations

Run the type check and local tests after installing dependencies and Chromium. The [tests](../test/) use local pages and simulated Sarvam responses. They require no API key.

```bash
npm run check
npm test
npm run eval:offline
npm run eval:pilot
npm run eval:audit
npm run test:callback
```

These checks open the running app in a browser. Start it with `npm start` first. They need no key.

| Command | Purpose |
| --- | --- |
| `npm run test:ui` | The main pages at 15 screen widths, with every sample recording. |
| `npm run test:film` | The film, its captions and its chapters. |
| `npm run test:live -- https://your-server.example` | A deployed copy, with one real browser callback. |
| `npm run probe:sites` | What the operator can see on each website it knows. |

The [offline matrix](../evals/offline.ts) runs **660 deterministic checks** across 11 language fixtures. It includes 110 recorded prompts and 550 derived or synthetic cases. These are component checks. The [callback test](../scripts/check-callback.ts) starts an isolated local server, schedules a real one-minute browser reminder and checks delivery, completion and history in Chromium.

`npm run eval:places` checks live postal and weather sources for one place in each of India’s 36 states and union territories. It uses no Sarvam credits.

<details>
<summary><strong>Run a live evaluation or export a replay</strong> · Uses Sarvam credits</summary>

Set `SARVAM_API_KEY` in `.env`. Audio call evaluations require FFmpeg. Video export also needs `ffprobe` and the Chromium installed by `npm run setup`.

| Command | Purpose |
| --- | --- |
| `node --env-file=.env scripts/check-sarvam.ts` | Check the speech, language, vision and judgment services. |
| `npm run eval:calls -- en:train` | Run the English train question from the demo. |
| `npm run eval:spoken` | Check examples in nine languages for changes in spoken meaning. |
| `npm run eval:private` | Check with 26 examples that personal questions stay hidden from people who watch a call. |
| `npm run eval:calls -- all` | Start a full run. **This replaces `data/report/calls.jsonl`.** |
| `npm run eval:calls -- rest` | Resume an interrupted run. |
| `npm run report` | Rebuild the [report card](report-card.md), [public records](../public/report.json) and README summary from saved results. This step runs locally. |

For a narrated replay, select **Watch the replay** and copy the `id` from its URL. Replace `REPLAY_ID` below. Omit `hi-IN,te-IN` for English only. Dubbing costs extra for each language.

```bash
npm run video -- REPLAY_ID hi-IN,te-IN
```

The [export script](../scripts/make-video.ts) writes videos to `data/video/REPLAY_ID/`.

</details>

## FAQ

**How do I control spending?** The [daily budget](../src/budget.ts) defaults to `DAILY_RUPEES=100`. At the estimated limit, the app pauses new calls, letters and background lookups until midnight in India. An active call can finish. The [web call budget](../src/meter.ts) is ₹3 on the hosted page and off by default in local development (`WEB_CALL_RUPEES`). Zero disables the corresponding limit. Some costs arrive after a request completes, so actual spend can exceed an estimate.

**Where does my data go?** Uploaded letters go to Document AI for text extraction. The [server](../src/server.ts) keeps the processed letter in memory for 15 minutes. [Callbacks](../src/watch.ts) and [saved replays](../src/replay.ts) use local files under `data/`. The dashboard uses a random browser ID. Anyone using the same browser profile may see its callback history. Saved preferences live in that browser and go to the operator when you call. Forgetting preferences leaves existing reminders in place. Review screenshots before sharing a replay link. A phone call can be [watched](#watch-a-phone-call-live) only after the caller asks for a code, and the live viewing code expires with the call. The phone provider may retain its own records.

**Can I use it without a microphone?** Yes. With live access, [try a call](../README.md#try-it-now) with a suggested question or press <kbd>#</kbd>, type your own and select **Say it**.

<details>
<summary><strong>Troubleshooting</strong></summary>

| Symptom | What to check |
| --- | --- |
| **No line** | Set `SARVAM_API_KEY` in the root `.env` and restart. [Local status](http://localhost:8787/api/info) reports whether a key is present. It cannot validate the key. |
| Chromium fails to start | Run `npm run setup` or set `BROWSER_PATH` to an installed browser executable. |
| The microphone stays off | Allow microphone access for `localhost` or use <kbd>#</kbd>. |
| Phone requests return `404` | Check the endpoint, port and `x-phone-secret` header. Confirm that `PHONE_SECRET` has 40 to 64 letters and digits, and is the same on both sides. |

</details>
