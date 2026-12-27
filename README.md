<h1 align="center">Trunk Call</h1>

<p align="center">
  <strong>A voice operator for anyone with a phone signal.</strong><br>
  <a href="https://13-234-200-110.sslip.io/#decision"><strong>Give the operator a task · 30 s</strong></a> &nbsp;·&nbsp;
  <a href="https://13-234-200-110.sslip.io/story.html">Watch the 60-second film</a> &nbsp;·&nbsp;
  <a href="https://13-234-200-110.sslip.io/keypad.html">Open the keypad</a> &nbsp;·&nbsp;
  <a href="https://13-234-200-110.sslip.io/report.html">Inspect the results</a>
</p>

<a href="https://13-234-200-110.sslip.io/"><img src="docs/media/trunk-call-home.png" width="100%" alt="Trunk Call home page with the Telugu keypad, a village and a train. The internet, one call away."></a>

<p align="center">
  <strong>Sarvam Year-End Hackathon 2026</strong> &nbsp; / &nbsp; Stop Procrastinating<br>
  <sub>TypeScript &nbsp; · &nbsp; Node.js &nbsp; · &nbsp; Playwright &nbsp; · &nbsp; Sarvam Voice Agents</sub>
</p>

**“Call me if the trip earns me ₹500 more. If it doesn’t, tell me before I book the truck.”**

Trunk Call is our **Stop Procrastinating** entry. A caller can delegate a market check, confirm a deadline and hang up. The operator checks the prices again, subtracts expenses and attempts a callback. It can also report that the target was missed or that it could not verify a price.

### [Try it in 30 seconds](https://13-234-200-110.sslip.io/#decision)

Choose a target and press **Confirm & hang up**. Change the target and try again. The demo runs the operator’s [comparison logic](src/operator/offer.ts) on [sample quotes](src/decision-demo.ts) with an accelerated clock. No microphone, sign-in, phone call or Sarvam credits. Captions are available in Telugu, Hindi and English. Speech uses the available device voices.

| Your instruction | What the operator does in the sample |
| --- | --- |
| Call if the trip earns at least ₹500 more | Rings at 8:30 AM when the estimated gain reaches ₹760. |
| Raise the target to ₹800 | Reports a ₹40 shortfall at the 9:45 AM final check. |
| Try a day with no verified prices | Reports that the outcome is unknown and leaves out the price. |
| After answering, try a ₹2,200 fare | At ₹34/kg, farm pickup now pays ₹40 more. The maximum fare for a ₹500 advantage was ₹1,660. |
| Instead, take just 300 kg with the original fare | Farm pickup pays ₹104 more. The fixed trip cost now takes a larger share of the sale. |

[Hear both sides of a Telugu call](https://13-234-200-110.sslip.io/) or [try a one-minute callback](https://13-234-200-110.sslip.io/keypad.html?lang=te&sample=train#tasks). Choose **Ring me in 1 min**, keep the tab open and answer. The server runs the timer. The browser plays a saved train answer without a microphone, phone number or API credits.

A farmer has 500 kg of tomatoes, two markets to choose from and a truck to pay for. **Which trip leaves more money in hand?**

With Trunk Call, the farmer can ask in Telugu from a basic phone. The operator checks published prices, asks about transport and commission, and reads back the estimated proceeds. The farmer can change a cost mid-call or ask for a callback when the estimate crosses a target.

The server does the browsing. The caller needs a voice connection. No smartphone, app, mobile data or Trunk Call account is required on the handset.

### When the driver calls back with a new price

After a fresh comparison and a confirmed pickup offer, ask **“How much can I pay the truck driver?”** Then try **“What if the driver asks for ₹2,200?”** Switch to **“కిరాయి ౧౪౦౦ అయితే?”** or **“अगर सिर्फ ३०० किलो हो तो?”** to change one assumption. **“Plan B”** ranks pickup and the best market trips. **“The buyer cancelled”** rules out pickup. **“The truck cancelled”** rules out the trip. **“Reset estimate”** restores the original inputs. Practice a counteroffer on the [free worksheet](https://13-234-200-110.sslip.io/tour.html#pickup) or read the [negotiation guide](docs/negotiation.md).

**“Call me tomorrow morning at eight if Chittoor beats pickup by at least ₹270 and rain is at most 1.8 mm.”** After checking the load and confirming the pickup terms, the operator reads back both conditions. Say **“call me either way”** if you also want to hear about a shortfall or missing data. A request covers one morning by default. A three-morning series requires confirmation. **“Cancel my morning brief”** stops the remaining checks. People handle bookings and payments.

**On a noisy line**, say **“Just the numbers”** for a short reading. Before disconnecting from a phone comparison, say **“Save my comparison”**. Call from the same mobile within ten minutes, say **“Resume comparison”** and give the single-use code in private. The operator checks prices again. Pickup agreements, private tasks and permission to call back stay out of the saved comparison. A service restart clears saved comparisons.

[Try the free calculation](https://13-234-200-110.sslip.io/#decision) · [Plan a call](docs/farm-plan.md) · [Coordinate with a group](docs/cooperative.md) · [Check participant outcomes](https://13-234-200-110.sslip.io/report.html#field)

[Try a call](#try-a-call) · [Market example](#when-the-higher-price-pays-less) · [Architecture](#how-it-works) · [Evidence](#report-card) · [Run locally](#quickstart) · [Phone setup](#connect-a-phone)

## Try a call

**Start with the [guided demo](https://13-234-200-110.sslip.io/showcase.html).** Play the saved Telugu question, hear the reply, then open the timetable that supports it. The voices are synthetic. The timetable is a dated example.

<a href="https://13-234-200-110.sslip.io/showcase.html"><img src="docs/media/telugu-call.png" width="100%" alt="Telugu caller asks when the Godavari Express leaves Visakhapatnam. The saved timetable for train 12727 shows 5:20 PM on the example screen."></a>

| Try it without credits | What you can verify |
| --- | --- |
| [Hear a question in your language](https://13-234-200-110.sslip.io/) | Choose a keypad language and press the green phone key. Inspect the saved answer and source. |
| [Change the callback decision](https://13-234-200-110.sslip.io/#decision) | Choose ₹500, ₹800 or a custom target. Open the calculation and compare the two outcomes. |
| [Compare two markets](https://13-234-200-110.sslip.io/tour.html) | Change the freight charge. Watch the estimated proceeds and the winning market change. |
| [Check a buyer’s offer](https://13-234-200-110.sslip.io/tour.html#pickup) | Confirm the pickup terms, find the price that matches a trip to the mandi and simulate a deadline. |
| [Share a truck](https://13-234-200-110.sslip.io/cooperative.html) | Split a fare between three loads by weight. The example works without a member account. |
| [Get a reminder in one minute](https://13-234-200-110.sslip.io/keypad.html#tasks) | Select **Ring me in 1 min**, keep the tab open, answer the browser chime and select **Mark done**. Check the timeline in History. |
| [Check a public scheme](https://13-234-200-110.sslip.io/schemes.html) | Review PM-KISAN, PMFBY or Ujjwala in Telugu, Hindi or English. The guide works offline after the first successful cache. |

**For a fresh lookup**, [open the keypad](https://13-234-200-110.sslip.io/keypad.html), select a language, press **Call** and speak. You can also press <kbd>#</kbd>, type a question and select **Say it**. Live calls and document reading use the host’s shared budget. The saved examples remain available when that budget runs out.

<details>
<summary><strong>11 keypad languages and three recorded walkthroughs</strong></summary>

| Key | Language | Key | Language | Key | Language |
| :---: | --- | :---: | --- | :---: | --- |
| 1 | हिन्दी · Hindi | 2 | తెలుగు · Telugu | 3 | தமிழ் · Tamil |
| 4 | ಕನ್ನಡ · Kannada | 5 | മലയാളം · Malayalam | 6 | मराठी · Marathi |
| 7 | ગુજરાતી · Gujarati | 8 | বাংলা · Bengali | 9 | ਪੰਜਾਬੀ · Punjabi |
| ✱ | ଓଡ଼ିଆ · Odia | 0 | English | # | Type a question |

[Telugu · 38 s](docs/media/proof-te.mp4) · [Hindi · 38 s](docs/media/proof-hi.mp4) · [English · 43 s](docs/media/proof-en.mp4) · [Download the film](docs/media/trunk-call-demo.mp4)

The film uses synthetic voices and shortens the wait for the browser callback. The separate handset test summary shows a connected call, with the answer confirmed by the listener. The automatic receipt did not recognize the acknowledgment. No personal recording is included. Language coverage differs by feature. The [recorded evaluation](docs/report-card.md) breaks down performance by language and task.

</details>

## When the higher price pays less

In the [sample calculator](https://13-234-200-110.sslip.io/tour.html), Chittoor offers ₹5 more per kilogram. For a 500 kg load, that adds ₹2,500 before expenses. The trip cost determines how much of it the farmer keeps.

| Sample sale of 500 kg | Madanapalle | Chittoor | Chittoor with higher freight |
| --- | ---: | ---: | ---: |
| Price per quintal | ₹2,800 | ₹3,300 | ₹3,300 |
| Gross proceeds | ₹14,000 | ₹16,500 | ₹16,500 |
| Commission | ₹0 | ₹330 | ₹330 |
| Transport | ₹600 | ₹1,400 | ₹3,000 |
| **Estimated take-home** | **₹13,400** | **₹14,770** | **₹13,170** |
| Difference from Madanapalle | — | **+₹1,370** | **−₹230** |

Change just one number and **Madanapalle comes out ahead by ₹230**. This illustration assumes the full load sells at the sample price. Actual weight, grade, spoilage, charges and the buyer’s offer can change the result.

Now suppose a buyer will collect all 500 kg at ₹29/kg with no deductions. That leaves ₹14,500. **₹29.54/kg at the farm would match Chittoor’s ₹14,770.** The [pickup calculator](src/operator/offer.ts) finds that price to the nearest qualifying paisa.

For a fresh lookup, select **Try two Annamayya markets**. The [market calculator](src/operator/markets.ts) checks for a common grade and date. Live pickup comparisons require today's quotes. The caller can then set a deadline, for example “Call me tomorrow before 10 AM if Madanapalle beats pickup by at least ₹500.” The operator reads back the terms and asks for separate permission to monitor the difference.

[Watch the narrated pilot · 62 s](https://13-234-200-110.sslip.io/pilot.mp4) · [Try the pilot](docs/pilot.md) · [Set up a cooperative or family desk](docs/cooperative.md) · [Review price checks](docs/pilot.md#independent-price-checks)

### Call me either way

After confirming the buyer’s offer, say **“Call me tomorrow before 10 AM if Madanapalle beats pickup by at least ₹500. Call me either way.”** Check the readback and confirm. The additional sentence opts into a final check 15 minutes before the deadline. Without it, the operator only calls when the condition is met.

One attempt covers all three outcomes. Phone availability, permission and spending limits still apply. On the web, keep the keypad open and check **My tasks** for the latest comparison, source and decision. [See the monitoring rules](docs/pilot.md#try-a-fresh-comparison).

### Missed a call on a shared phone?

Say **“Start private tasks”** at the start of a phone call. Keep the eight-digit code for the tasks you create on that call. Private callbacks begin with a generic message. To recover a result, call from the same mobile, say **“I missed your call”** and give the code in private. Say **“My tasks”** to review, reschedule or cancel work. The code expires after 31 days and individual tasks can expire earlier. [Read the commands and privacy limits](docs/phone.md).

## What can the operator finish?

| Caller request | What happens next |
| --- | --- |
| “Tell me when my train is more than 30 minutes late.” | The [train operator](src/operator/trains.ts) checks the service, direction and origin date before acting on a delay report. |
| “Will it rain tomorrow in Kalikiri?” | The [forecast lookup](src/operator/forecast.ts) identifies the place and date. The caller can interrupt to correct the village. |
| “What do I need to do about this letter?” | On the web keypad, [Document AI](src/letter.ts) reads a JPG, PNG or PDF up to 10 MB. A quoted future deadline can become a reminder. |
| “Call me back with the answer.” | During an eligible slow search, the operator asks permission to finish in the background. Wait for confirmation before hanging up. |

### What counts as a completed callback?

**Try “Remind me tomorrow to submit my PM-KISAN form.”** Give a time when asked, such as “9 AM.” The operator saves a reminder in India time. It leaves form submission to the caller. The dedicated reminder flow handles today and tomorrow in English, Hindi and Telugu for PM-KISAN, PMFBY and Ujjwala.

When a one-time reminder arrives, say **“Done”** to mark it complete or **“Not yet”** to request another ring in 15 minutes. Each postponement requires a reply, with at most two per reminder. A deadline can close the window sooner. The free browser demo offers these controls on screen.

You can also close a reminder before it rings. Try **“Cancel my crop insurance reminder”** or **“I finished my PM Kisan form, mark it done.”** Trunk Call changes the matching reminder on your own line. If several match and the current callback does not identify one, it leaves them unchanged. A reminder marked complete records what you told the operator. It cannot verify that a government office received the form.

A browser reminder rings in the original open tab. A real phone callback uses a configured Sarvam number and returns to the requesting mobile.

**Requested → Dial attempted → Connected → Acknowledged**

For ordinary phone updates, a qualifying connected call can count as delivered. A separate receipt records an explicit response such as **“I heard it”**. Only a task-specific confirmation such as **“Done”** marks a reminder complete. A private result requires unlocking before acknowledgement. See the [operating guide](docs/recovery.md) for receipt checks, monitoring and restore drills.

The [handset demo](https://13-234-200-110.sslip.io/showcase.html#handset) lets a caller verify those stages. On a configured line, say **“callback demo”**, consent to one attempt, note the eight-digit receipt and hang up. On the return call, listen to the saved train time and say **“received”** or **“అందింది”**. The private receipt expires after 15 minutes. A missed call stays marked as missed.

[Callback implementation](src/handset.ts) · [Observe a call with permission](https://13-234-200-110.sslip.io/watch) · [Field-test protocol](docs/field-tests.md)

## How it works

Both the telephone and web keypad use the same [TypeScript operator](src/call.ts). Sarvam handles speech and language. Application code checks evidence, calculates costs and controls when an action can proceed.

```mermaid
flowchart LR
    P["Keypad phone"] --> V["Voice Agents"]
    W["Web keypad"] --> S["Saaras · Bulbul"]
    V --> O["Trunk Call operator"]
    S --> O
    O --> B["Browser and tools"]
    B --> E{"Evidence sufficient?"}
    E -->|Yes| R["Speak the result"]
    E -->|No| Q["Clarify or explain the gap"]
    O -->|With consent| T["Scheduled task"]
    T -->|Recheck| B
    T -->|Deliver| C["Phone or browser callback"]
    classDef core fill:#162541,stroke:#162541,color:#ffffff
    classDef task fill:#ffd063,stroke:#bb650b,color:#162541
    class O core
    class T task
```

| Responsibility | Implementation |
| --- | --- |
| Conversation | [Voice Agents](src/phone.ts) handles calls. [Saaras and Bulbul](src/sarvam/speech.ts) handle web speech. [Sarvam 105B](src/call.ts) selects tools and asks follow-up questions. |
| Browser research | [Managed Agents](src/sarvam/scout.ts) finds candidate pages. [Playwright](src/operator/browser.ts) opens them. [Token Factory](src/sarvam/see.ts) helps interpret pages. |
| Evidence and permissions | [Prism](src/sarvam/prism.ts) assists with decisions. [Source checks](src/operator/proof.ts) compare quotes and numbers. [Action checks](src/operator/gate.ts) restrict sensitive steps. |
| Language and documents | [Dictate](src/sarvam/dictate.ts), [Mayura](src/sarvam/text.ts) and [Document AI](src/sarvam/document.ts) handle field values, translation and document extraction. [Content Studio](src/sarvam/dubbing.ts) can dub saved replays. |
| Follow-through | The [scheduler](src/watch.ts) rechecks conditions. The [exchange](src/exchange.ts) connects the result to the original caller or browser. |

[Engineering guide](docs/engineering.md) · [Source catalogue](src/operator/sites.ts) · [Call permissions](docs/engineering.md#when-the-operator-asks-permission)

## Report card

### Run an independent pilot

| Question | How to check it |
| --- | --- |
| Can a first-time caller finish and explain the decision? | [Start a private 30-task study](https://13-234-200-110.sslip.io/field.html#study-setup) with [consenting volunteers](docs/field-tests.md#run-a-private-study). |
| How long until the caller hears the answer? | Compare [handset stopwatch measurements and server timings](docs/phone.md#measuring-a-response). |
| Did an official market report support the price? | [Review the publication](docs/pilot.md#review-an-official-daily-report) and confirm the same market, crop, grade and date. |
| Would a cooperative pay for it? | [Review a proposal](docs/cooperative.md#review-a-real-sponsor-proposal) and distinguish agreed trials, assigned costs and actual reported payment. |
| Can a second machine read a backup? | [Verify an encrypted copy](docs/recovery.md#encrypted-windows-copy) in isolation before any recovery. |

These tools support an evaluation. They do not establish adoption, revenue, live response times or independent price coverage on their own.

**December 27 · [Callback and privacy checks](docs/field-tests.md#december-27-release-checks)** cover missed calls, consent, delivery failures and the time to the first operator response. These are controlled tests. The December 25 speech results below remain a separate historical measurement.

<!-- numbers -->
**95 graded correct · 11 unanswered · 4 wrong** in 110 synthetic calls on an earlier build, 25 December 2026. Estimated Sarvam usage was **₹38.08**, excluding web searches.

> [!IMPORTANT]
> A subsequent [price audit](evals/audit.ts) flagged **six** of the 95 positive grades. The answers described market prices as retail prices. That leaves **89 of 110** originally positive grades without this flag. This is historical evidence from synthetic speech on a quiet line. Current handset accuracy still needs a fresh field evaluation.

The median wait was **15.7 seconds** and the 95th percentile was **66.6 seconds** across 107 timed replies. Three 100-second timeouts are excluded. Timing ends at the last recorded operator text with playback disabled. Prism contributed to both answering and grading.

[Explore all 110 calls](https://13-234-200-110.sslip.io/report.html) · [Read the breakdown](docs/report-card.md) · [Inspect raw results](public/report.json) · [Review test questions](evals/questions.ts)

## Quickstart

Install [Node.js 24 or newer](https://nodejs.org/) and npm. From a terminal, run

```bash
git clone https://github.com/JakkulaVeerababu/trunk-call.git
cd trunk-call
npm ci
npm run setup
npm start
```

Open [localhost:8787](http://localhost:8787/). Try the [guided demo](http://localhost:8787/showcase.html), [market calculator](http://localhost:8787/tour.html) or [browser reminder](http://localhost:8787/keypad.html#tasks). All three work without provider credentials.

**Enable live calls.** Copy [`.env.example`](.env.example) to `.env`, set `SARVAM_API_KEY` and restart. Keep the server bound to loopback during development. The first general web search can create a `trunk-call-scout` agent in the associated Sarvam account. Live use spends credits.

### Connect a phone

Follow the [phone setup guide](docs/phone.md) for the Voice Agent, number, HTTPS endpoints and outbound credentials. The [deployment guide](docs/server.md) covers separate web and phone services, spending limits and optional invitations. The dial-in number is shared separately.

### Tests and evaluations

Run these checks locally without Sarvam credentials.

```bash
npm run check
npm test
npm run eval:offline
npm run eval:pilot
npm run eval:audit
npm run test:callback
```

The [offline suite](evals/offline.ts) checks 110 recorded prompts and 550 derived or synthetic cases. Another [793 pilot cases](evals/pilot.ts) cover price calculations, deadlines, consent, source conflicts and cache expiry. The [callback test](scripts/check-callback.ts) waits for a real one-minute browser timer and checks acknowledgment and history. For live evaluations, replay export and troubleshooting, see the [engineering guide](docs/engineering.md#tests-and-evaluations).

## Privacy and operating limits

- **Permissions.** The operator requests confirmation before sensitive actions. Never share passwords, banking credentials, Aadhaar numbers or one-time codes.
- **Shared phones and browsers.** Optional [farm profiles](docs/pilot.md#voice-shortcuts-for-a-personal-mobile) expire after 30 days. Use a personal mobile and keep the spoken code private. Other users of the same browser profile can see its callback history. Review screenshots before sharing a replay.
- **Call viewing.** A caller can request a short-lived watch code. The [viewing layer](src/viewing.ts) filters private content. Say “stop watching” to end access.
- **Storage.** Uploaded documents go to Document AI. The application keeps the processed letter in memory for 15 minutes. Scheduled jobs and saved replays use local files under `data/`.
- **Spending.** Daily limits use estimated costs. In-flight requests can finish after a limit is reached. See the [budget controls](src/budget.ts) before opening a public line.

---

**Help improve a call.** [Report a reproducible issue](https://github.com/JakkulaVeerababu/trunk-call/issues) with the language, a fictional example, expected answer and observed behavior. Remove private documents, contact details and credentials.

<p align="center">
  <a href="https://13-234-200-110.sslip.io/"><strong>Open Trunk Call</strong></a> &nbsp;·&nbsp;
  <a href="docs/engineering.md">Engineering guide</a> &nbsp;·&nbsp;
  <a href="docs/field-tests.md">Field tests</a> &nbsp;·&nbsp;
  <a href="https://13-234-200-110.sslip.io/report.html">Results</a>
</p>
