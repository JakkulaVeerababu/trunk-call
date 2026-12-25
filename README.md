# [![Trunk Call — The whole internet, one phone call away. Watch the Charminar Express demo.](docs/media/trunk-call.svg)](docs/media/proof-en.mp4)

<p align="center">
  <a href="https://13-234-200-110.sslip.io"><strong>Try it live</strong></a> (no sign-up, small daily limit)
</p>

<p align="center">
  <strong>Watch the demo</strong><br>
  <a href="docs/media/proof-te.mp4">తెలుగు&nbsp;·&nbsp;Telugu</a> &nbsp;·&nbsp;
  <a href="docs/media/proof-hi.mp4">हिन्दी&nbsp;·&nbsp;Hindi</a> &nbsp;·&nbsp;
  <a href="docs/media/proof-en.mp4">English</a>
</p>

**Trunk Call lets you use the web from a keypad phone.** Ask about a crop price, a train or tomorrow’s rain in one of 11 languages. An AI operator built on Sarvam opens the website, asks for any missing details and reads the answer back. In the web app, you can also watch each step and inspect the source.

Built for the **Sarvam Year-End Hackathon 2026** · *Stop Procrastinating* track.

[Quickstart](#quickstart) · [Try a call](#try-a-call) · [How it works](#how-it-works) · [Report card](#report-card) · [Connect a phone](#connect-a-phone) · [FAQ](#faq)

## One call, one timetable

> **చార్మినార్ ఎక్స్‌ప్రెస్ హైదరాబాద్ నుంచి ఎన్ని గంటలకు బయలుదేరుతుంది?**
>
> What time does the Charminar Express leave Hyderabad?

A train name alone can match both directions. Trunk Call [checks the order of stops](src/operator/trains.ts) to find the train leaving Hyderabad.

In the [English test call](public/report.json) on 25 December 2026, it found **12760** to Tambaram and answered **6 pm, platform 5**. The test record includes the exact text behind that answer.

| Station | Platform | Departure |
| --- | --- | --- |
| `HYDERABAD DECAN 0 kms` | `Platform: 5` | `D Source (Day 1) 18:00 (Day 1)` |

These are excerpts from that day’s timetable. Each new lookup reads the page again.

## Quickstart

Install [Node.js 24 or newer](https://nodejs.org/) with npm. You can explore the keypad, read the test transcripts and run the test suite without a Sarvam key or phone number.

```bash
git clone https://github.com/JakkulaVeerababu/trunk-call.git
cd trunk-call
npm ci
npm run setup
```

**For live calls**, copy [`.env.example`](.env.example) to `.env` with `cp .env.example .env` in Bash or `Copy-Item .env.example .env` in PowerShell. Set `SARVAM_API_KEY` to your [Sarvam API key](https://indus.sarvam.ai/key-management). Live requests use credits. The web app needs no phone configuration.

```bash
npm start
```

Open the [web keypad](http://localhost:8787/) or the [interactive report card](http://localhost:8787/report.html). Without a key the keypad shows **No line**. Restart the server after changing `.env`.

> [!TIP]
> Already have Chrome or Chromium? Skip `npm run setup` and set `BROWSER_PATH` in `.env` to the browser executable. Set it in your shell too for `npm test` and `npm run eval:places`, which skip `.env`.

## Try a call

Select <kbd>2</kbd> for Telugu or <kbd>0</kbd> for English. Choose a question under **Try asking** to start immediately, or press **Call** and speak. To type, press <kbd>#</kbd>, enter your question and select **Say it**.

<details>
<summary><strong>See all 11 languages on the keypad</strong></summary>

<table>
  <tr><td><kbd>1</kbd> हिन्दी · Hindi</td><td><kbd>2</kbd> తెలుగు · Telugu</td><td><kbd>3</kbd> தமிழ் · Tamil</td></tr>
  <tr><td><kbd>4</kbd> ಕನ್ನಡ · Kannada</td><td><kbd>5</kbd> മലയാളം · Malayalam</td><td><kbd>6</kbd> मराठी · Marathi</td></tr>
  <tr><td><kbd>7</kbd> ગુજરાતી · Gujarati</td><td><kbd>8</kbd> বাংলা · Bengali</td><td><kbd>9</kbd> ਪੰਜਾਬੀ · Punjabi</td></tr>
  <tr><td><kbd>*</kbd> ଓଡ଼ିଆ · Odia</td><td><kbd>0</kbd> English</td><td><kbd>#</kbd> Type</td></tr>
</table>

</details>

| Try this | What to look for |
| --- | --- |
| “Will it rain tomorrow in Kalikiri village?” | Select **Open the page** to compare the quoted date and location with the forecast. |
| “What’s the price of brinjal in Dommeru?” | Listen for the market or state, the date and the unit. A state price can differ from the price in your village. |
| “Call me when onions in Gondal go above ₹2,000 a quintal.” | Find the alert under **I will ring you when**. Use **Cancel** to stop the checks. |
| “Every morning at 7, tell me the price of brinjal in Dommeru.” | It rings at that time with a fresh, checked answer. It also works for a daily medicine reminder. Say “stop the daily calls” to end them. |
| “Help me fill out the practice complaint form.” | Use a fictional name and report a broken street light. Listen to the readback and try saying **no**. The [practice form](public/practice.html) never contacts a real office. |
| **Read my letter** | Choose a sample JPG, PNG or PDF up to 10 MB. The operator explains the notice and offers a reminder if it can verify a future deadline. |

The **Call record** shows browser steps, permission checks and estimated Sarvam credits. On a completed lookup, select **Save a replay** before ending the call. **Watch the replay** opens the saved screenshots, actions and source quotes.

## How it works

```mermaid
flowchart TD
    Web["Web keypad · voice or text"] --> Call["Operator · Sarvam 105B"]
    Phone["Phone · Sarvam Voice Agents"] --> Call
    Call --> Browser["Playwright + Token Factory"]
    Browser -->|"Click or submit"| Gate{"Action check"}
    Gate -->|"Allowed or confirmed"| Browser
    Gate -->|"Blocked or declined"| Skip["Stop the action"]
    Browser -->|"Answer and quotes"| Proof{"Page check"}
    Proof -->|"Try again"| Browser
    Proof -->|"Pass"| Reply["Check the wording and speak"]
```

### Finding the right village

Trunk Call [writes Indian scripts in Latin letters](src/operator/letters.ts) first, so దొమ్మేరు becomes `dommeru`. It then [matches spellings against post offices](src/operator/placenames.ts), using the district and state to narrow the search. If no place has the name it heard, it looks for [the one that sounds closest](src/operator/placenames.ts) in the caller’s own states, and says which place it used. It can [remember a useful URL](src/operator/routes.ts) and read the page afresh on the next call.

### Checking the answer twice

A price can appear on the right page and still belong to the wrong crop. Even a correct price can change meaning if the translation swaps quintals for kilos.

1. [On the page](src/operator/proof.ts), the operator matches quoted text, rejects suspicious instructions and checks proposed numbers against the page and the question. Sarvam Prism checks the surrounding rows and headings. If Prism is unavailable, the local checks can still pass with `support: null`.
2. [Before speaking](src/operator/spoken.ts), the operator checks whether the wording changed a number, unit, place, item or date. If the wording fails twice, [the call](src/call.ts) falls back to [translating the checked answer](src/wording.ts).

### Asking permission

The [action rules](src/operator/gate.ts) block fields identified as passwords, one-time codes, CAPTCHAs, payment details or identity numbers. When a click or submission is flagged as consequential, the operator reads back the filled fields and asks for a clear yes. Silence or hesitation stops that action. If Prism cannot assess the risk, links and actions with lookup labels can proceed. Other clicks and submissions require permission.

<details>
<summary><strong>Where the operator looks first</strong></summary>

| Question | Starting points |
| --- | --- |
| Crop and vegetable prices | Mandi Bhav India, Vegetable Market Price, VFPCK Kerala, Department of Consumer Affairs |
| Rain and forecasts | Yr, India Meteorological Department |
| PIN codes and village details | Postal PIN Code, VillageInfo |
| Nearby places and government hospitals | OpenStreetMap and [hospital matching](src/operator/hospitals.ts) |
| Train schedules and live running status | etrain.info, Indian Railways |
| Other questions | [Sarvam Managed Agents](src/sarvam/scout.ts) for web search, followed by a visit to the source page |

For current prices, the [market lookup](src/operator/prices.ts) prefers the local mandi, then the district, then a state estimate from a private site. The [navigator](src/operator/navigator.ts) initially rejects dated prices older than 10 days. After a stale result it can accept one up to 30 days old. Check the date and geographic scope before using a quote.

The first general web search can create and deploy a search agent named `trunk-call-scout` in your Sarvam account.

See the [source list](src/operator/sites.ts) and [public website rules](src/operator/web.ts). The operator avoids private network addresses and moves on when it detects a site refusing automation.

</details>

<details>
<summary><strong>Which Sarvam products handle each step</strong></summary>

| Component | Role |
| --- | --- |
| [Saaras v4 and Bulbul v4 Flash](src/sarvam/speech.ts) | Transcribe the caller and speak the reply in the web app. |
| [Sarvam 105B](src/call.ts) | Manage the conversation, ask follow-up questions and choose tasks. |
| [Token Factory](src/sarvam/see.ts) | Read the page with GLM 5.3 Flash. Gemma 4 can join when the first model is slow or busy. |
| [Prism](src/sarvam/prism.ts) | Assess actions, interpret consent and check proposed answers and spoken wording. |
| [Dictate](src/sarvam/dictate.ts) and [Mayura](src/sarvam/text.ts) | Turn spoken replies into form values and translate text. |
| [Document AI](src/sarvam/document.ts) | Extract text from a bill or notice for the [letter reader](src/letter.ts). |
| [Voice Agents](src/phone.ts) and [Content Studio](src/sarvam/dubbing.ts) | Connect phone calls and dub saved replays, respectively. |

</details>

## Report card

<!-- numbers -->
The 25 December 2026 evaluation ran 110 spoken calls, ten in each of 11 languages. **95 were correct, 11 ended without an answer and 4 were wrong.** The median wait was 16 seconds. Estimated Sarvam usage was ₹38.08, excluding web searches.

In the [December 2026 run](docs/report-card.md), all 11 onion price questions passed. Six of 11 hospital searches ended without an answer. The test callers used synthetic voices on a quiet line, and Prism helped grade the results. Real callers, regional accents and noisy connections still need wider testing.

[Results by language and task](docs/report-card.md) · [All 110 call records](public/report.json) · [Questions and expected answers](evals/questions.ts)

## Tests and evaluations

With dependencies and Chromium installed, run these checks **without a Sarvam key**.

```bash
npm run check
npm test
```

The [test suite](test/) uses local pages and stand-ins for Sarvam. Separately, `npm run eval:places` checks live postal and weather sources for one place in each of India’s 36 states and union territories without spending Sarvam credits.

<details>
<summary><strong>Run a live evaluation or export a replay</strong> · Uses Sarvam credits</summary>

Set your key in `.env` first. Audio call evaluations require FFmpeg. Video export also needs `ffprobe` and the Chromium installed by `npm run setup`.

| Command | What it does |
| --- | --- |
| `node --env-file=.env scripts/check-sarvam.ts` | Send small requests to test the speech, language, vision and judgment services. |
| `npm run eval:calls -- en:train` | Run the English train question from the demo. |
| `npm run eval:spoken` | Check 27 labelled examples in nine languages for changes in spoken meaning. |
| `npm run eval:calls -- all` | Start a fresh full evaluation. This replaces the local results in `data/report/calls.jsonl`. |
| `npm run eval:calls -- rest` | Resume a partial full evaluation. |
| `npm run report` | After a full run, rebuild the Markdown report, web report data and README summary locally. |

To make a narrated replay, copy the `id` from the **Watch the replay** URL and replace `REPLAY_ID` below. Omit `hi-IN,te-IN` for English only. Dubbing adds a charge for each target language.

```bash
npm run video -- REPLAY_ID hi-IN,te-IN
```

The [export script](scripts/make-video.ts) writes the videos to `data/video/REPLAY_ID/`.

</details>

## Connect a phone

A browser call and an incoming phone call use the [same operator](src/call.ts). Sarvam Voice Agents handles speech on the phone line. The first live Telugu test on 25 December 2026 took about 15–21 seconds per answer after the request reached the app. The demo number is private.

1. Follow the [phone setup guide](docs/phone.md) to connect your number. Set a random `PHONE_SECRET` of at least 20 characters.
2. Route your public HTTPS address to the phone listener on `127.0.0.1:8788` and set `PUBLIC_URL`. Keep the web app on port `8787` private. Anyone who can use it can spend your credits.
3. With the server running, use `npm run try:phone -- "What time does the Charminar Express leave Hyderabad?" English` in a second terminal. This exercises the phone endpoints and uses Sarvam credits without dialing a number.

**Waiting on a slow search?** When the operator offers to ring back, you can hang up. Keep the server running. The [exchange](src/exchange.ts) rings the original browser, even if it has to wait for the page to reopen. Outbound phone calls require the `VOICE_*` settings and an Indian mobile number. Missed-call returns still need testing on a real handset.

[Voice Agent instructions](docs/genie-message.md) · [Always-on server guide](docs/server.md) · [Phone implementation](src/phone.ts)

## FAQ

**How do I control spending?** The [daily budget](src/budget.ts) defaults to `DAILY_RUPEES=100`. Once the estimate reaches that amount, the app refuses new calls and letter uploads and pauses background lookups. An active call can finish. The counter resets at midnight in India. Setting it to `0` removes the limit.

**What happens to my data?** [Document AI](src/sarvam/document.ts) receives an uploaded letter for text extraction. The [server](src/server.ts) caches the processed letter in memory for 15 minutes. [Callbacks](src/watch.ts) and [saved replays](src/replay.ts) use local files under `data/`. A replay can contain screenshots and form values. Review it before sharing its link.

**Do I need a microphone?** No. Choose a language on the [keypad](#try-a-call), then use <kbd>#</kbd> to type or select a suggested question. Live requests still need a key.

### Troubleshooting

| Symptom | What to check |
| --- | --- |
| **No line** | Set `SARVAM_API_KEY` in the project root’s `.env` and restart. [Local status](http://localhost:8787/api/info) shows `ready` when a key is present. It does not validate the key. |
| Chromium cannot start | Run `npm run setup` again or point `BROWSER_PATH` at an installed Chrome or Chromium executable. |
| The microphone stays off | Allow microphone access for `localhost` or use <kbd>#</kbd>. |
| A phone request returns `404` | Check the POST path, the phone port and the `x-phone-secret` header. The server refuses missing, short or mismatched secrets. |

If you [report a problem](https://github.com/JakkulaVeerababu/trunk-call/issues), include the language, a sample question and the step that failed. Remove keys, phone numbers and personal documents.
