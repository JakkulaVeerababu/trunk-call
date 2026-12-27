<h1 align="center"><img src="public/illustrations/mark.svg" width="34" height="34" alt=""> Trunk Call</h1>

<p align="center">
  <strong>Give a voice agent a task from a basic phone.</strong><br>
  Ask once. Hang up. We’ll call you back.
</p>

<p align="center">
  <a href="https://13-234-200-110.sslip.io/#decision"><strong>Try the demo</strong></a>
  · <a href="https://13-234-200-110.sslip.io/story.html">Watch film</a>
  · <a href="https://13-234-200-110.sslip.io/keypad.html">Keypad</a>
  · <a href="#quickstart">Setup</a>
</p>

<a href="https://13-234-200-110.sslip.io/"><img src="docs/media/trunk-call-home.png" width="100%" alt="Trunk Call home page. An illustrated keypad phone greets the caller in Telugu beside a train crossing farmland."></a>

<p align="center">
  <strong>Sarvam Year-End Hackathon 2026</strong> · Stop&nbsp;Procrastinating<br>
  <sub><a href="#try-a-call">Calls</a> · <a href="#how-it-works">Architecture</a> · <a href="#report-card">Evaluation</a> · <a href="#connect-a-phone">Phone</a> · <a href="#privacy-and-operating-limits">Privacy</a></sub>
</p>

## Is the trip worth it?

> “Call me if I’ll earn ₹500 more by taking my tomatoes to Chittoor. Either way, tell me before I book the truck.”

A farmer has 500 kg of tomatoes. A buyer will collect the lot at ₹29/kg, leaving **₹14,500**. The wholesale market pays more per kilo, but the farmer has to cover transport and commission. Prices can change before the truck leaves.

After the farmer hangs up, Trunk Call checks prices online, subtracts the costs and calls back in the farmer’s language. The server handles the search, so **the caller needs no app or mobile data**.

### Try the demo in 30 seconds

1. [Open the sample task](https://13-234-200-110.sslip.io/#decision). Keep the **₹500** target and select **Confirm & hang up**.
2. Choose **Skip to call**, then **Answer call**. At 8:30 AM, the market clears the target. Open **How the numbers add up** to see why.
3. Select **₹2,200 fare**. The revised estimate now favours farm pickup by **₹40**. The original callback stays visible for comparison.

<a href="https://13-234-200-110.sslip.io/#decision"><img src="docs/media/market-decision.png" width="100%" alt="Sample call at 8:30 AM. The original trip beats pickup by ₹760. With the revised ₹2,200 fare, pickup pays ₹40 more."></a>

This browser demo uses [sample prices](src/decision-demo.ts), an accelerated clock and the [live alert logic](src/operator/offer.ts). It needs no sign-in, microphone or API credits. Read captions in Telugu, Hindi or English. Speech uses your device’s available voices.

<details>
<summary><strong>Check the arithmetic and try two failure cases</strong></summary>

### When the higher price pays less

At ₹34/kg, Chittoor offers ₹5 more per kilo than the buyer. The market charges 2% commission. Farm pickup pays **₹14,500** with no deductions.

| Sale of 500 kg | Original trip | Revised trip |
| --- | ---: | ---: |
| Gross sale | ₹17,000 | ₹17,000 |
| Commission | ₹340 | ₹340 |
| Freight | ₹1,400 | ₹2,200 |
| **Take-home amount** | **₹15,260** | **₹14,460** |
| Change vs pickup | +₹760 | −₹40 |

The farmer can spend up to **₹1,660 on freight** and still earn ₹500 more than pickup. These estimates assume the entire load sells at the quoted price.

- **Raise the target to ₹800.** At the final check, 9:45 AM IST, the operator reports a ₹40 shortfall.
- **Select “Try a day with no verified prices”.** The operator reports the missing evidence and gives no estimate.

A live caller can add “call me either way” to the original request before confirming. This schedules a final check 15 minutes before the deadline if the target hasn’t been met. [See the monitoring rules](docs/pilot.md#try-a-fresh-comparison).

</details>

## Try a call

| Experience | What to try |
| --- | --- |
| [Hear a Telugu conversation](https://13-234-200-110.sslip.io/showcase.html)<br><sub>Saved synthetic speech</sub> | Listen to both voices and check the train time against the dated timetable. |
| [Get a browser callback](https://13-234-200-110.sslip.io/keypad.html?lang=te&sample=train#tasks)<br><sub>Server timer and saved audio</sub> | Choose **Ring me in 1 min**. Keep the tab open, answer the chime and check **History**. |
| [Negotiate a sale](https://13-234-200-110.sslip.io/tour.html#pickup)<br><sub>Sample worksheet</sub> | Change the fare, practise a buyer conversation or see what happens if the truck cancels. |
| [Ask a live question](https://13-234-200-110.sslip.io/keypad.html)<br><sub>Shared Sarvam credits</sub> | Select a language, press **Call** and speak. To type, press <kbd>#</kbd> and select **Say it**. |
| [Check a handset callback](https://13-234-200-110.sslip.io/showcase.html#handset)<br><sub>Phone service and a saved answer</sub> | From your own mobile, call the configured number and say “Callback demo”. Confirm one attempt and keep the receipt code private. |

<details>
<summary><strong>Listen in Telugu, explore all 11 keypad languages or watch a walkthrough</strong></summary>

<a href="https://13-234-200-110.sslip.io/showcase.html"><img src="docs/media/telugu-call.png" width="100%" alt="A Telugu caller asks about the Godavari Express. The saved 25 December 2026 example shows a 5:20 PM departure from Visakhapatnam."></a>

| **1** हिन्दी<br>Hindi | **2** తెలుగు<br>Telugu | **3** தமிழ்<br>Tamil |
| :---: | :---: | :---: |
| **4** ಕನ್ನಡ<br>Kannada | **5** മലയാളം<br>Malayalam | **6** मराठी<br>Marathi |
| **7** ગુજરાતી<br>Gujarati | **8** বাংলা<br>Bengali | **9** ਪੰਜਾਬੀ<br>Punjabi |
| **✱** ଓଡ଼ିଆ<br>Odia | **0** English | **#** Type<br>a question |

Feature coverage varies by language. The [language breakdown](docs/report-card.md) covers the recorded evaluation.

**Walkthroughs** &nbsp; [Telugu](docs/media/proof-te.mp4) · [Hindi](docs/media/proof-hi.mp4) · [English](docs/media/proof-en.mp4) · [Farm pilot](docs/media/pilot-walkthrough.mp4) · [One-minute film](docs/media/trunk-call-demo.mp4)

The film uses synthetic voices and compresses the browser callback wait. For travel, check the current timetable.

</details>

## What can the operator finish?

| Ask | What happens |
| --- | --- |
| “What is the first train from Lucknow to Delhi tomorrow morning?” | The [timetable reader](src/operator/between.ts) filters departures by route, operating day and time. A [delay alert](src/operator/journey.ts) separately checks the train number, origin date and reported delay. |
| “Remind me tomorrow at 9 AM to submit my PM-KISAN form.” | The operator schedules a reminder. Say **Done** to close it or **Not yet** for another call in 15 minutes, up to twice. The caller submits the form. |
| “What do I need to do about this letter?” | On the web keypad, [Document AI](src/letter.ts) reads a JPG, PNG or PDF up to 10 MB. The caller can turn a quoted future deadline into a reminder. |
| “What if the buyer backs out?” | After a confirmed offer, compare the remaining trips. Say **The truck cancelled** to consider pickup instead. [Practise the conversation](docs/negotiation.md). |

<details>
<summary><strong>Combine a price target and a rain forecast in one Telugu request</strong></summary>

Once the farmer confirms the load and pickup offer, they can ask in Telugu.

> రేపు ఉదయం ఎనిమిది గంటలకు పికప్ కంటే చిత్తూరులో కనీసం ₹270 ఎక్కువ వస్తే వర్షం 1.8 mm మించకపోతే కాల్ చేయండి.
>
> “Call me tomorrow morning at eight if Chittoor beats pickup by at least ₹270 and rain is at most 1.8 mm.”

The operator reads back both conditions for confirmation. Missing rain data stays unknown. One morning is the default. A [three-morning series](docs/farm-plan.md) needs confirmation, and **Cancel my morning brief** stops the remaining checks. The farmer decides whether to book a truck or sell.

</details>

### What counts as a completed callback?

Trunk Call tracks **scheduled → attempted → connected → acknowledged**. A caller saying “Received” confirms they heard the update. Saying “Done” closes a reminder. Neither response verifies a sale, payment or form submission.

In the [handset trial documented in the film](https://13-234-200-110.sslip.io/story.html), the listener confirmed hearing “5:20 PM”. The automatic receipt recorded only a connection.

## How it works

Phone calls through Sarvam Voice Agents and requests from the browser keypad reach the same [TypeScript operator](src/call.ts). Sarvam handles speech and language. Application code calculates prices, checks sources and decides when an authorised task can run.

```mermaid
flowchart TD
    P["Basic phone"] --> O["Trunk Call operator"]
    W["Web keypad"] --> O
    O -->|Look up| B["Read sources and check evidence"]
    O -->|With permission| S["Save a task and its deadline"]
    S -->|When due| B
    B -->|Verified| A["Calculate and explain the result"]
    B -->|Unclear| Q["Ask for a detail or explain the gap"]
    A --> D["Reply now or call back"]
    Q --> D
    classDef operator fill:#162541,stroke:#162541,color:#fff
    classDef result fill:#ffce65,stroke:#ba6814,color:#162541
    class O operator
    class D result
```

<details>
<summary><strong>Follow a request through the code</strong></summary>

| Stage | Implementation |
| --- | --- |
| **Listen** | [Sarvam Voice Agents](src/phone.ts) connects the telephone. [Saaras and Bulbul](src/sarvam/speech.ts) handle web audio. [Turn handling](src/turn-taking.ts) joins interrupted speech and keeps follow-up questions separate. |
| **Look up** | Sarvam 105B selects tools. Structured readers handle [trains](src/operator/between.ts), [weather](src/operator/forecast.ts) and [market prices](src/operator/markets.ts). For broader searches, [Managed Agents](src/sarvam/scout.ts) finds pages and [Playwright](src/operator/browser.ts) opens them. |
| **Verify** | [Evidence checks](src/operator/proof.ts) compare quotes and figures with the page. [Prism](src/sarvam/prism.ts) helps assess the evidence and [permission checks](src/operator/gate.ts) guard sensitive actions. |
| **Follow through** | The [scheduler](src/watch.ts) saves confirmed work in [SQLite](src/store.ts). The [exchange](src/exchange.ts) returns updates to the original phone or browser. |

</details>

[Engineering guide](docs/engineering.md) · [Source catalogue](src/operator/sites.ts) · [Call permissions](docs/engineering.md#when-the-operator-asks-permission) · [Deployment](docs/server.md) · [Recovery](docs/recovery.md)

## Report card

### Recorded speech evaluation · 25 December 2026

<!-- numbers -->
**95 graded correct · 11 unanswered · 4 wrong** across 110 synthetic calls on 25 December 2026. They measure the build of that day. Estimated Sarvam usage was **₹38.08**, excluding web searches.

A [second audit](evals/audit.ts) flagged **6 of the 95 positive grades** because the answers described wholesale market prices as retail prices. That leaves 89 positive grades without this flag. Independent review is still pending. Prism contributed to both answering and grading.

Median response time was **15.7 seconds** and the 95th percentile was **66.6 seconds** across 107 timed replies. We excluded 3 timeouts of 100 seconds. Timing ended at the last recorded operator text with playback disabled. [Handset timing](docs/phone.md#measuring-a-response) requires a separate measurement.
<!-- /numbers -->

[Explore the calls](https://13-234-200-110.sslip.io/report.html) · [Inspect the records](public/report.json) · [Read the methodology](docs/report-card.md) · [Review the prompts](evals/questions.ts)

<details>
<summary><strong>Run an independent field or sponsor pilot</strong></summary>

- **Field study.** [Record three tasks per volunteer](https://13-234-200-110.sslip.io/field.html#study-setup) for ten consenting participants. Track independent completion, understanding, calculation errors and acknowledged callbacks. [Study protocol](docs/field-tests.md#run-a-private-study).
- **Market data.** A [reviewed official export](docs/pilot.md#review-an-official-daily-report) can corroborate matching quotes. A conflict blocks the ranking. Coverage depends on the records installed.
- **Cooperatives.** [Split a truck fare](https://13-234-200-110.sslip.io/cooperative.html) or [review a sponsor pilot](docs/cooperative.md#review-a-real-sponsor-proposal). The coordinator records proposed prices, actual responses and reported payments separately.

</details>

## Quickstart

Install [Node.js 24 or newer](https://nodejs.org/) and npm. The sample experiences work without provider credentials.

```bash
git clone https://github.com/JakkulaVeerababu/trunk-call.git
cd trunk-call
npm ci
npm run setup
cp .env.example .env
npm start
```

Open [the local demo](http://127.0.0.1:8787/#decision). On Windows PowerShell, use `Copy-Item .env.example .env` for the copy step. Keep an existing `.env` if you already have one.

**For live web calls**, set `SARVAM_API_KEY` in `.env` and restart. The first general web search can create a `trunk-call-scout` agent in your Sarvam account. Live use spends credits. Keep the [example configuration](.env.example) bound to loopback while developing.

### Connect a phone

Follow the [phone setup guide](docs/phone.md) to connect a Sarvam Voice Agent, a number, HTTPS endpoints and outbound credentials. We share the dial-in number separately. Review the [server guide](docs/server.md) before opening a public line.

### Tests and evaluations

```bash
npm run check
npm test
npm run eval:offline
npm run eval:pilot
npm run eval:audit
npm run test:callback
```

The [offline suite](evals/offline.ts) checks 110 recorded prompts and 550 derived or synthetic cases. The [pilot suite](evals/pilot.ts) covers 793 cases including deadlines, consent, price calculations and cache expiry. The [callback test](scripts/check-callback.ts) waits for a one-minute browser timer. These checks run without paid calls.

## Privacy and operating limits

- **Shared phones.** Say **Start private tasks** before creating sensitive reminders. A private callback opens with a generic greeting. Use the original mobile and the private code to [recover an update](docs/phone.md).
- **Interrupted comparisons.** Say **Save my comparison** before disconnecting. Resume on the same mobile within ten minutes using a single-use code. The operator checks prices again. A restart clears the saved inputs.
- **Documents and viewing.** Uploaded letters go to Document AI. Processed text stays in memory for 15 minutes. Keep [watch codes](src/viewing.ts) private and review screenshots before sharing. Other users of the same browser profile may see its history.
- **Availability.** Callbacks depend on consent, the delivery window, phone availability and the [shared budget](src/budget.ts). Cost estimates can lag in-flight requests. Never share passwords, banking details or one-time bank codes.

---

**Found a problem?** [Report a reproducible example](https://github.com/JakkulaVeerababu/trunk-call/issues) with the language, a fictional request, the expected answer and what happened. Remove phone numbers, credentials and private documents.

<p align="center">
  <a href="https://13-234-200-110.sslip.io/#decision"><strong>Try Trunk Call</strong></a>
  &nbsp; · &nbsp; <a href="https://13-234-200-110.sslip.io/schemes.html">Scheme guide</a>
  &nbsp; · &nbsp; <a href="docs/engineering.md">Developer documentation</a>
</p>
