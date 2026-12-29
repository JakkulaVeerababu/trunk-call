<h1 align="center"><img src="public/illustrations/mark.svg" width="52" height="52" alt=""><br>Trunk Call</h1>

<p align="center">
  <strong>The internet, one call away.</strong><br>
  Ask in your language. Hang up. Get a call back when the answer matters.
</p>

<p align="center">
  <a href="https://13-234-200-110.sslip.io/"><strong>Open Trunk Call</strong></a> &nbsp;·&nbsp;
  <a href="https://13-234-200-110.sslip.io/#decision"><strong>Try the 30-second demo</strong></a> &nbsp;·&nbsp;
  <a href="https://13-234-200-110.sslip.io/#story">First call · 1 min</a> &nbsp;·&nbsp;
  <a href="https://13-234-200-110.sslip.io/#harvest-film">Harvest to sale · 2 min</a>
</p>

<p align="center">
  <a href="https://github.com/JakkulaVeerababu/trunk-call/actions/workflows/ci.yml"><img src="https://github.com/JakkulaVeerababu/trunk-call/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI on main"></a>
  <a href="#voice-and-language"><img src="https://img.shields.io/badge/Spoken_languages-11-2f62ff" alt="11 spoken languages"></a>
  <a href="#run-it-yourself"><img src="https://img.shields.io/badge/Node.js-24_%7C_26-162541" alt="Tested on Node.js 24 and 26"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-8db0ff" alt="MIT license"></a>
</p>

<a href="https://13-234-200-110.sslip.io/"><img src="docs/media/trunk-call-home.png" width="100%" alt="Trunk Call home page with a keypad phone greeting the caller in Telugu. Each key offers a different language."></a>

<p align="center">
  <strong>Sarvam Year-End Hackathon 2026</strong> · Stop&nbsp;Procrastinating · Team ELITE&nbsp;FORCES<br>
  <sub><a href="#try-it-now">Demo</a> &nbsp;·&nbsp; <a href="#voice-and-language">Voice</a> &nbsp;·&nbsp; <a href="#what-people-can-ask">Tasks</a> &nbsp;·&nbsp; <a href="#results">Results</a> &nbsp;·&nbsp; <a href="#how-it-works">Architecture</a> &nbsp;·&nbsp; <a href="#built-on-sarvam">Sarvam</a> &nbsp;·&nbsp; <a href="#run-it-yourself">Quickstart</a> &nbsp;·&nbsp; <a href="docs/README.md">Docs</a></sub>
</p>

A farmer has 500 kg of tomatoes and an hour to book a truck. The wholesale market pays more per kilo. **Will the trip still pay after transport and commission?**

Trunk Call brings the web to a basic phone. Its AI operator answers in 11 languages. It checks public websites, explains the numbers aloud and, with permission, keeps working after the caller hangs up. The server does the browsing, so the caller needs only a voice connection.

## Try it now

> “Will I make at least ₹500 more if I take my tomatoes to Chittoor? Call me either way before 10 AM.”

1. **[Open the price callback](https://13-234-200-110.sslip.io/#decision)** and choose **₹500**. Select **Confirm & hang up**.
2. **Keep the tab open.** Wait for the ring or select **Skip to call**. Choose **Answer call**. At 8:30 AM the market is **₹760 ahead**.
3. **Try the ₹2,200 fare.** The buyer collecting at the farm now pays **₹40 more**. The selling price stayed the same. The truck changed the decision.

This browser demo uses sample prices, saved speech and an accelerated clock. It needs no account, microphone, phone number or AI credits. It places no call and books no transport.

<a href="https://13-234-200-110.sslip.io/#decision"><img src="docs/media/market-decision.png" width="100%" alt="The sample callback shows the target was reached. Changing the truck fare reverses the result in favour of pickup."></a>

<details>
<summary><strong>Check the maths and try a target the market misses</strong></summary>

The buyer collects at ₹29/kg. The mandi (wholesale market) offers ₹34/kg and charges 2% commission. Both estimates assume the whole load sells.

| Option | Gross | Commission | Freight | Take home | Versus pickup |
| --- | ---: | ---: | ---: | ---: | ---: |
| Farm pickup | ₹14,500 | ₹0 | ₹0 | **₹14,500** | — |
| Chittoor | ₹17,000 | ₹340 | ₹1,400 | **₹15,260** | +₹760 |
| Chittoor at the higher fare | ₹17,000 | ₹340 | ₹2,200 | **₹14,460** | −₹40 |

To earn ₹500 extra, the farmer can offer the driver **up to ₹1,660**. Raise the target to **₹800** with the original fare and replay. At 9:45 AM the operator reports that the trip falls ₹40 short of the target. The farmer still has 15 minutes to decide.

[Work through the calculation](docs/farm-plan.md) · [Compare a buyer’s offer](https://13-234-200-110.sslip.io/#tour/pickup) · [Practice a counteroffer](docs/negotiation.md)

</details>

### Choose your call

| Experience | How to try it | What happens |
| --- | --- | --- |
| [Listen in Telugu](https://13-234-200-110.sslip.io/#showcase) | Play the question and answer alongside the train timetable. | Free replay with saved evidence. |
| [Wait one minute](https://13-234-200-110.sslip.io/#keypad/te/train) | Choose **My tasks → Ring me in 1 min**. Keep this tab open. Select **Answer → Mark done → History**. | A real timer rings in the browser and plays a saved answer for free. |
| [Ask a live question](https://13-234-200-110.sslip.io/#keypad) | Pick a language and press **Call**. Speak or press <kbd>#</kbd> to type. | The operator uses the team’s [shared credits](src/budget.ts) and looks up sources as needed. |
| [Receive a phone call](https://13-234-200-110.sslip.io/#showcase/handset) | From your Indian mobile, dial the line in the judging notes. Say “Callback demo” and confirm. | One return attempt to that mobile with a sample train time. Carrier charges may apply. |

**[Check availability](https://13-234-200-110.sslip.io/#availability)** for web calls, telephone service and callbacks. Live services have usage limits. The browser examples and films work even when the call budget runs out. [See a complete train lookup](#one-call-start-to-finish).

## Voice and language

**తెలుగు · हिन्दी · தமிழ் · ಕನ್ನಡ · മലയാളം · मराठी · ગુજરાતી · বাংলা · ਪੰਜਾਬੀ · ଓଡ଼ିଆ · English**

A single unclear word can change the entire lookup. Here is a [Telugu test case](test/spoken-crops.test.ts) where the crop name came through as “పెడకాయి”.

| Turn | In Telugu | What the operator knows |
| --- | --- | --- |
| Transcript | ఈ రోజు ఏలూరులో పెడకాయి కిలో రేటు ఎంత ఉంది? | The caller wants today’s price per kilo in Eluru. The crop is unclear. |
| Operator | మీరు బెండకాయ ధర అడుగుతున్నారా, వంకాయ ధర అడుగుతున్నారా? | “Do you mean okra or brinjal?” |
| Caller | బెండకాయండి. | “Okra.” The operator keeps Eluru, today and the unit, then continues the lookup. |

The caller only has to repeat **one word**. A price still needs a matching source.

<details>
<summary><strong>What happens when someone interrupts, switches languages or corrects the operator?</strong></summary>

- **“Stop. Tell me tomorrow’s weather.”** The [interruption handler](src/operator/interruptions.ts) cancels the earlier turn and keeps the new question. [Replay tests](test/phone-replay.test.ts) cover repeated transcripts and stale answers.
- **“Speak in Hindi.”** [Voice commands](test/voice-commands.test.ts) cover language changes. [Localised forecast replies](src/operator/native-weather.ts) cover supported places and phrases.
- **“Who is leading this hackathon?”** The [event checks](src/operator/spoken-events.ts) distinguish organisers and reject a ranking from a different competition. [See the cases](test/spoken-events.test.ts).

These tests start with transcripts. Real microphones, accents and network conditions can change what the speech service hears. Telugu, Hindi and English have the broadest coverage. The other eight languages still need native-speaker checks on handsets.

</details>

## What people can ask

| Ask Trunk Call | What it does |
| --- | --- |
| “Remind me tomorrow at 9 to submit my PM-KISAN form.” | Asks whether you finished. **Done** closes the task. **Not yet** delays it 15 minutes, up to twice within the deadline. Silence adds no reminder. |
| “Call me back in five minutes.” | Confirms a [scheduled return](docs/phone.md#understanding-a-scheduled-return-call) to the requesting mobile. Hanging up alone gives no permission. |
| “What’s the first train from Lucknow to Delhi tomorrow?” | Checks [train options](src/operator/between.ts). For a specific service it can also [watch for a reported delay](src/operator/journey.ts). |
| “If it won’t rain tomorrow, call at 6 AM with the Madanapalle tomato price.” | Confirms the market, checks both sources and requires an explicit zero-rain forecast. Missing weather data cannot trigger the call. |
| “Call when this phone drops below ₹20,000.” | Watches the [model and full purchase price](docs/phone.md#when-a-price-falls) for up to 14 days. Monthly instalments do not qualify. |
| “Call Mom and tell her I’ll be home late.” | [Rehearse both sides](https://13-234-200-110.sslip.io/#connect/te) in the browser. Live family messaging is a separate, consent-based pilot. |

<details>
<summary><strong>For farmers and cooperatives · harvest, transport and the final sale</strong></summary>

1. Open the [harvest planner](https://13-234-200-110.sslip.io/#harvest) and choose **Try 500 kg of tomatoes**. Compare routes and pickup, change costs and review the questions before starting a live call.
2. [Compare two to four markets](src/operator/markets.ts) by variety, grade and unit on a common trading day within three days. The single-market watch covers tomato, onion, potato and brinjal in **Madanapalle, Mulakalacheruvu, Chittoor, Tirupati and Gondal**. It requires a same-day local wholesale quote. A state average cannot trigger it.
3. In the [cooperative desk](https://13-234-200-110.sslip.io/#cooperative), try splitting the truck fare. In a [private group](docs/cooperative.md), members approve their shares again if loads change. The desk coordinates requests without collecting money or booking trucks.
4. After the sale, enter the accepted weight, rate and deductions. Compare the actual take-home amount with the estimate. Anyone using the same browser profile can read a saved notebook entry.

For a [live pickup alert](docs/pilot.md#try-a-fresh-comparison), confirm the minimum gain and deadline after a fresh comparison. “Call me either way” adds a final check 15 minutes before the deadline if the target is still unmet. You can also [resume a comparison](docs/phone.md#resume-a-market-comparison) on the same mobile or request a [combined morning update](docs/farm-plan.md#get-a-combined-update).

Market lookups can use Mandi Bhav India, a third-party source reporting modal prices per quintal. Operators can also [review official imports](docs/pilot.md#review-an-official-daily-report). Check the date, grade and location before travelling.

[Watch the pilot walkthrough](docs/media/pilot-walkthrough.mp4) · [Review transport with a coordinator](https://13-234-200-110.sslip.io/#cooperative/review)

</details>

<details>
<summary><strong>For households · shared phones, private messages and paperwork</strong></summary>

- **Family messages.** In [Connect](https://13-234-200-110.sslip.io/#connect), choose **Open Connect → Use a sample code → Confirm message → Answer as Mom → Someone else answered**. The message stays hidden. This text-only rehearsal also works in [Hindi](https://13-234-200-110.sslip.io/#connect/hi) and [Telugu](https://13-234-200-110.sslip.io/#connect/te). It never dials anyone. The [private pilot](docs/connect.md) requires in-person enrolment, permission for each sender and an unused recipient code. Connection, opening, acknowledgment and reply are separate events.
- **Shared phones.** Say “Start private tasks” at the start of a call. The same mobile and a private task code unlock those tasks. Ask “What do I have to do today?” to review, complete or postpone an item. [Private task guide](docs/phone.md#private-tasks-on-a-shared-phone)
- **Paperwork.** [Read a letter](src/letter.ts) from a photo or PDF on the web, check the dated [scheme guides](https://13-234-200-110.sslip.io/#schemes) or [practice a complaint](https://13-234-200-110.sslip.io/#practice). Practice submissions stay inside the demo.
- **Help with a lookup.** Say “watch code” and share the temporary code with a trusted person at [Watch a call](https://13-234-200-110.sslip.io/#watch). The [viewer](src/viewing.ts) hides private lookups, forms and reminders. Say “Stop watching” or hang up.

</details>

<details>
<summary><strong>Explore all twelve tools on the web keypad</strong></summary>

[Open Tools](https://13-234-200-110.sslip.io/#tools). Click a key, or focus it with its number, <kbd>*</kbd> or <kbd>#</kbd> and press <kbd>Enter</kbd>. Finish a live call before switching tools. **Home** returns you to your place.

[![The twelve tools in a list, beside a panel that shows what the chosen tool does](docs/media/tools.png)](https://13-234-200-110.sslip.io/#tools)

</details>

## One call, start to finish

> గోదావరి ఎక్స్‌ప్రెస్ విశాఖపట్నం నుంచి ఎన్ని గంటలకు బయలుదేరుతుంది?<br>
> *What time does the Godavari Express leave Visakhapatnam?*

In a [saved test on 25 December 2026](public/report-2026-12-25.json), the operator opened the timetable for train **12727** on etrain.info. It matched the station to **17:20 (Day 1)** and read back **5:20 PM** in Telugu. That historical timetable illustrates how the operator checks a source. Recheck your train before travelling.

<details>
<summary><strong>Watch the films or verify a handset callback</strong></summary>

[![A keypad phone takes a question in Telugu and rings back with a train time](docs/media/trunk-call.gif)](https://13-234-200-110.sslip.io/)

| Film | Web player | Repository copy |
| --- | --- | --- |
| First call · saved train answer, synthetic voices and a shortened browser wait | [Watch 1 min](https://13-234-200-110.sslip.io/#story) | [MP4](docs/media/trunk-call-demo.mp4) |
| Harvest to sale · illustrated walkthrough of a farmer’s decision | [Watch 2 min](https://13-234-200-110.sslip.io/#harvest-film) | [MP4](docs/media/harvest-to-sale.mp4) |

For the [handset demo](docs/phone.md#one-time-callback-demonstration), keep the eight-digit receipt code private. Say **“received”**, **“అందింది”** or **“मिल गया”** on the return call. Check the [receipt](https://13-234-200-110.sslip.io/#showcase/handset) within 15 minutes. A restart can expire it sooner. The receipt distinguishes a connection from a spoken acknowledgment.

</details>

## Results

**104 correct · 2 unanswered · 4 wrong** across 110 synthetic calls in the 28 December 2026 evaluation. The median wait for the final **text** was **6.3 seconds** and the 95th percentile was **18.2 seconds**. Phone network delay and spoken playback are outside that measurement.

The team fixed failures and reran the same questions. These results describe a known test set on a quiet line. New speakers and live phone calls need separate evaluation.

[Explore the calls](https://13-234-200-110.sslip.io/#report) · [Read the report card](docs/report-card.md) · [Questions](evals/questions.ts) · [Grading](evals/grade.ts) · [Raw results](public/report.json)

<details>
<summary><strong>Compare test rounds, costs, errors and changes in grading</strong></summary>

<!-- numbers -->
We asked 110 spoken questions, ten in each of 11 languages, and marked every answer. 77 of them need a website. The other 33 set a reminder, set an alert or ask for a payment that the operator must refuse, and they are easier.

| Test calls | Right | No answer | Wrong | Usual wait | 19 of 20 waited less than | Sarvam credits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 25 December 2026 | **94** | 11 | 5 | 15.7 s | 66.6 s | ₹38.08, without web searches |
| 28 December 2026 | **104** | 2 | 4 | 6.3 s | 18.2 s | ₹24.19, with web searches |

**Read these numbers with care.**

- This was the third run that day. In the first one 94 calls were right, 2 had no answer and 14 were wrong. We repaired what had failed and asked the same questions again. [More about it](docs/report-card.md#earlier-rounds).
- The callers are synthetic voices on a quiet line. Real calls are harder.
- Weakest tasks on 28 December 2026: onion price (8 of 11) and rain in a village (10 of 11). We knew these questions while we improved the operator, so new questions would be harder.
- On 25 December 2026, 6 of the 94 right answers gave a wholesale price as a retail price, which now counts as wrong. [What else changed](docs/report-card.md#earlier-rounds) between the two days.
- An answer that gives a wholesale price as a retail price counts as wrong.
- Sarvam Prism helped with both the answers and the marking. No person outside the team has marked these calls yet.
- The wait ends at the last text of the operator, before it is spoken. Calls that ran out of time after 100 seconds are left out: 3 on 25 December 2026 and 0 on 28 December 2026. [The wait on a telephone](docs/phone.md#measuring-a-response) is measured separately.
<!-- /numbers -->

</details>

<details>
<summary><strong>Inspect the offline release checks</strong></summary>

At [build 7d8679c](https://github.com/JakkulaVeerababu/trunk-call/commit/7d8679c1eca154a356e2567b776f3812244b16bc), the local verification run passed **897 tests**. [All 11 CI jobs](https://github.com/JakkulaVeerababu/trunk-call/actions/runs/52330265776) passed, including checks on Node.js 24 and 26 and a browser callback.

| Suite | Cases | What it checks |
| --- | ---: | --- |
| [Language fixtures](evals/offline.ts) | 660 | Expected behaviour across eleven languages |
| [Market pilot](evals/pilot.ts) | 793 | Prices, units, evidence and deadlines |
| [Reliability](evals/reliability.ts) | 12,736 | Times, refusals, distinct requests and price types |
| [Scheduling conversations](evals/journeys.ts) | 2,160 | Confirmations, declines, ambiguity, expiry, corrections and subject changes |

These are software checks. The [saved-answer audit](evals/audit.ts) compares recorded English answers with recorded quotes. It cannot measure speech recognition or the freshness of a website today.

</details>

## Limits we know about

One handset listener reported hearing the sample time. The server recorded a connection but no spoken acknowledgment. That leaves the delivery rate unknown. We have no independent field study or confirmed willingness to pay.

The [field kit](docs/field-tests.md) and [independent review protocol](docs/blind-pilot.md) separate consented observations from practice runs. [Try a field task](https://13-234-200-110.sslip.io/#field/participate), [inspect the trial form](https://13-234-200-110.sslip.io/#field) or [see eligible outcomes](https://13-234-200-110.sslip.io/#report/field). A cooperative can [review a sponsor proposal](docs/cooperative.md#review-a-real-sponsor-proposal) before [starting a pilot](docs/cooperative.md#start-a-pilot).

## How it works

The [evidence panel](src/evidence.ts) labels an answer **Verified**, **Estimate**, **Older information** or **Limited evidence**. Expand the source to check the date, place and units. Even a matching quote can be misinterpreted. [See the known limits](#limits-we-know-about).

The [telephone line](src/phone.ts) and [web keypad](src/server.ts) share the same [operator](src/call.ts). The operator decides whether to answer now, clarify a detail or ask for permission to keep working.

<img src="docs/media/how-it-works.svg" width="100%" alt="Speech becomes a request. The operator checks a website, verifies the answer and speaks it. A confirmed task can run later and trigger a callback.">

| Stage | Follow the code |
| --- | --- |
| Listen | [Turn handling](src/turn-taking.ts) joins clipped phrases. [Crop clarification](src/operator/spoken-crops.ts) preserves the original question while resolving an unclear word. |
| Look up | Dedicated readers handle [trains](src/operator/trains.ts), [weather](src/operator/forecast.ts), [prices](src/operator/prices.ts) and [nearby hospitals](src/operator/hospitals.ts). For broader questions a [search agent](src/sarvam/scout.ts) finds candidate pages and [Playwright](src/operator/browser.ts) opens them. |
| Check | [Evidence checks](src/operator/proof.ts) compare quotations and figures against page content. A [second check](src/operator/spoken.ts) compares the spoken wording with the supported answer. Sites can block access or present stale information. |
| Follow up | The [scheduler](src/watch.ts) persists confirmed tasks in [SQLite](src/store.ts). The [exchange](src/exchange.ts) sends a due callback to the original mobile or open browser, subject to [delivery limits](docs/phone.md#limits). |

## Built on Sarvam

Ten Sarvam services support the application. Each request uses only the services it needs. We used Dubbing separately for the walkthroughs.

<details>
<summary><strong>Map each Sarvam service to its implementation</strong></summary>

| Sarvam product | Its job here | Code |
| --- | --- | --- |
| **Voice Agents** | Answers the phone line and places the calls back | [phone.ts](src/phone.ts) |
| **Saaras** | Turns live speech into text on web calls, mixed languages included | [speech.ts](src/sarvam/speech.ts) |
| **Bulbul** | Synthesizes live replies on web calls | [speech.ts](src/sarvam/speech.ts) |
| **Sarvam 105B** | Understands the caller, picks the tool and words the answer | [call.ts](src/call.ts) |
| **Managed Agents** | Searches the web for pages worth opening | [scout.ts](src/sarvam/scout.ts) |
| **Token Factory** | GLM and Gemma, hosted by Sarvam, read pages and screenshots | [navigator.ts](src/operator/navigator.ts) |
| **Prism** | Checks whether a quote supports an answer and flags private questions | [prism.ts](src/sarvam/prism.ts) |
| **Mayura** | Translates questions and proven answers | [text.ts](src/sarvam/text.ts) |
| **Document AI** | Reads letters and notices | [document.ts](src/sarvam/document.ts) |
| **Dictate** | Turns a spoken answer into the one value that a form needs | [dictate.ts](src/sarvam/dictate.ts) |
| **Dubbing** | Makes the [Telugu](docs/media/proof-te.mp4) and [Hindi](docs/media/proof-hi.mp4) versions of our [walkthrough](docs/media/proof-en.mp4) | [dubbing.ts](src/sarvam/dubbing.ts) |

</details>

## Privacy and safety

- Ordinary phone callbacks return to the requesting mobile. The [family pilot](docs/connect.md) has separate enrolment and consent rules.
- Sarvam processes speech and may retain provider records. The server stores scheduled tasks and saved replays. Processed letters stay in memory for 15 minutes. Anyone sharing your browser profile may see local history. [Review the data flow](docs/engineering.md).
- Keep passwords, one-time codes and banking details private. The operator [asks before submitting forms](src/operator/gate.ts), refuses payments and stops at protected steps such as CAPTCHAs. Use local emergency services for urgent help.

## Run it yourself

Use **[Node.js 24 or newer](https://nodejs.org/)**. The examples, films and browser callback need no API key.

```bash
git clone https://github.com/JakkulaVeerababu/trunk-call.git
cd trunk-call
npm ci
npm run setup
npm start
```

Setup downloads Chromium. On Linux, run `npx playwright install-deps chromium` if system libraries are missing. Open the [local market demo](http://127.0.0.1:8787/#decision) or [local Telugu callback](http://127.0.0.1:8787/#keypad/te/train).

| Goal | Next step |
| --- | --- |
| Check the build | Run `npm run verify` for types, lint, tests and offline evaluations. |
| Test the browser | Run `npm run test:callback` for an isolated one-minute callback. With the local server running, use `npm run test:ui` for layout and interaction checks. |
| Enable live web calls | Copy [`.env.example`](.env.example) to `.env`, set `SARVAM_API_KEY` and restart. Live calls consume credits. The first general search may create a `trunk-call-scout` agent in your account. |
| Connect a telephone | Follow the [Voice Agents setup](docs/phone.md) for the line, permissions and return number. |
| Deploy and operate | Review [access and spending limits](docs/server.md), [recovery](docs/recovery.md) and the [deployment scripts](deploy). |

<details>
<summary><strong>Find the implementation</strong></summary>

- [Application](src) · [Website readers](src/operator) · [Sarvam clients](src/sarvam) · [Browser interface](public)
- [Test suite](test) · [Concurrent calls and restart tests](test/phone-load.test.ts) · [Evaluation scripts](evals)
- [Phone response timing](docs/phone.md#measuring-a-response) · [One-use sponsored calls](docs/phone.md#one-use-sponsored-returns) · [Private cooperative sessions](docs/cooperative.md#use-a-private-phone-session)

</details>

## Contributing

A useful [issue](https://github.com/JakkulaVeerababu/trunk-call/issues/new/choose) includes the language, a fictional example of what you said, what you expected and what happened. Remove real numbers, private codes and personal recordings. Report security concerns [privately](SECURITY.md).

[Contributor guide](CONTRIBUTING.md) · [Documentation index](docs/README.md) · [Engineering guide](docs/engineering.md) · [MIT license](LICENSE) · [Font licenses](public/fonts)
