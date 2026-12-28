<h1 align="center"><img src="public/illustrations/mark.svg" width="56" height="56" alt=""><br>Trunk Call</h1>

<p align="center">
  <strong>The internet, one call away.</strong><br>
  Call from a basic phone and ask in your own language. An AI operator checks public websites,<br>
  reads the answer aloud and, with your permission, calls back when the task takes time.
</p>

<p align="center">
  <a href="https://13-234-200-110.sslip.io/"><strong>Open the live app</strong></a>
  &nbsp;·&nbsp;
  <a href="https://13-234-200-110.sslip.io/#decision"><strong>Try the 30-second demo</strong></a>
  &nbsp;·&nbsp;
  <a href="https://13-234-200-110.sslip.io/#harvest-film"><strong>Harvest to sale · 2 min</strong></a>
  &nbsp;·&nbsp;
  <a href="https://13-234-200-110.sslip.io/#story"><strong>First call · 1 min</strong></a>
  &nbsp;·&nbsp;
  <a href="https://13-234-200-110.sslip.io/#report"><strong>Inspect the results</strong></a>
</p>

<p align="center">
  <a href="https://github.com/JakkulaVeerababu/trunk-call/actions/workflows/ci.yml"><img src="https://github.com/JakkulaVeerababu/trunk-call/actions/workflows/ci.yml/badge.svg?branch=main" alt="Automatic checks on the main branch"></a>
  <img src="https://img.shields.io/badge/Node.js-24_and_26-162541" alt="Tested on Node.js 24 and 26">
  <img src="https://img.shields.io/badge/languages-11-e8622a" alt="11 languages">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-ffce65" alt="MIT license"></a>
</p>

<a href="https://13-234-200-110.sslip.io/"><img src="docs/media/trunk-call-home.png" width="100%" alt="A navy keypad phone in a dark studio says hello in Telugu. Its keys carry the names of eleven languages. The headline reads: The internet, one call away."></a>

<p align="center">
  <strong>Sarvam Year-End Hackathon 2026</strong> · Stop&nbsp;Procrastinating · Team ELITE&nbsp;FORCES<br>
  <sub><a href="#try-it-now">Try it</a> · <a href="#one-call-start-to-finish">One call</a> · <a href="#what-people-can-ask">Features</a> · <a href="#how-it-works">Architecture</a> · <a href="#built-on-sarvam">Sarvam</a> · <a href="#results">Results</a> · <a href="#limits-we-know-about">Limits</a> · <a href="#run-it-yourself">Quickstart</a></sub>
</p>

The [home page](https://13-234-200-110.sslip.io/) has **Tools**, twelve jobs on the twelve keys of a phone. Pick one with a click, or press its number on your keyboard. Choose **Home** to return to your place. Finish a live call before switching tools.

<a href="https://13-234-200-110.sslip.io/#tools"><img src="docs/media/tools.png" width="100%" alt="Twelve tools laid out like the keys of a phone: call, my tasks, trains, prices, price call, harvest, transport, family, schemes, forms, watch and results."></a>

In India, a trunk call once meant asking an operator to connect you to another town. **This operator connects you to the web.** The server handles the browsing and keeps checking after you hang up. All you need is a voice connection. No smartphone, app, typing or mobile data required.

## Try it now

> “Will I earn at least ₹500 more if I take my tomatoes to Chittoor? Call me either way before 10 AM. I need to book the truck.”

[Open the market demo](https://13-234-200-110.sslip.io/#decision), choose a target and select **Confirm & hang up**. Keep the tab open. The page runs the comparison with sample prices, a fast clock and saved speech. It uses no microphone, phone number or AI credits.

| Choose a scenario | What happens on the sample day | Why it matters |
| --- | --- | --- |
| Keep the **₹500** target | At 8:30 AM the market is **₹760 ahead** after costs. | The farmer has time to negotiate a fare. |
| Raise the target to **₹800** | At 9:45 AM the market is **₹40 short of the target**. | The farmer still gets an answer before the deadline. |
| Choose **Try a day with no verified prices** | The operator explains which evidence is missing. | The farmer knows to check with the buyer. |

<a href="https://13-234-200-110.sslip.io/#decision"><img src="docs/media/market-decision.png" width="100%" alt="The tomato demo with sample prices. The market reached the target of ₹500 extra, so the page rings. After changing the truck to ₹2,200, selling at the farm pays ₹40 more."></a>

<details>
<summary><strong>Check the arithmetic and change the truck fare</strong></summary>

The buyer collects all 500 kg at ₹29/kg, leaving **₹14,500**. The mandi, a wholesale market, offers ₹34/kg. The farmer pays a 2% commission and transport.

| Choice | Gross sale | Commission | Transport | Take home | Compared with pickup |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sell at the farm | ₹14,500 | ₹0 | ₹0 | **₹14,500** | — |
| Go to Chittoor | ₹17,000 | ₹340 | ₹1,400 | **₹15,260** | **₹760 more** |
| Go after a fare increase | ₹17,000 | ₹340 | ₹2,200 | **₹14,460** | **₹40 less** |

The highest fare that still clears the ₹500 target is **₹1,660**. Change the fare to ₹2,200 and the better choice flips to pickup. Both estimates assume the whole load sells at the quoted rate.

[Walk through the calculation](docs/farm-plan.md) · [Try the buyer worksheet](https://13-234-200-110.sslip.io/#tour/pickup) · [Watch the pilot walkthrough](docs/media/pilot-walkthrough.mp4)

</details>

### Choose how to try Trunk Call

[Check service availability](https://13-234-200-110.sslip.io/#availability) before starting a live call. The panel shows web and phone capacity, callback availability and the date of the latest reviewed market record. A ready line still depends on the network and voice provider.

| Experience | What to do | What runs |
| --- | --- | --- |
| [Guided Telugu call](https://13-234-200-110.sslip.io/#showcase) | Listen to the question and answer alongside the timetable. | Saved voices and evidence. Free replay. |
| [Browser callback](https://13-234-200-110.sslip.io/#keypad/te/train) | Select **My tasks → Ring me in 1 min**. Leave the tab open, **Answer**, then **Mark done** and check **History**. | Real timer and browser ring with a saved train answer. Free, even without a microphone. |
| [Live web call](https://13-234-200-110.sslip.io/#keypad) | Select a language and press **Call**. Speak or press <kbd>#</kbd> to type. | Live AI and website lookups as needed. Uses the team’s shared credits. |
| [Handset callback](https://13-234-200-110.sslip.io/#showcase/handset) | From your own Indian mobile, dial the line shared in the judging notes. Say **“Callback demo”** and confirm. | One return attempt to the same mobile with a sample train time. Requires phone service and available credits. Normal carrier charges may apply. |

## One call, start to finish

<a href="https://13-234-200-110.sslip.io/#story"><img src="docs/media/trunk-call.gif" width="100%" alt="The home page film. A keypad phone comes close and listens in Telugu, turns away into the dark when the caller hangs up, then swings back, rings and shows 5:20 PM, platform 8."></a>

<p align="center"><sub>Scroll the <a href="https://13-234-200-110.sslip.io/">home page</a> to turn this film yourself. The <a href="https://13-234-200-110.sslip.io/#story">one-minute film</a> shows the browser callback with synthetic voices, a saved timetable and a shortened wait.</sub></p>

Here is the lookup behind the example. On 25 December 2026 a synthetic caller asked a question in Telugu. The operator opened the timetable during the test.

| Step | Recorded example |
| --- | --- |
| **The caller asks** | “గోదావరి ఎక్స్‌ప్రెస్ విశాఖపట్నం నుంచి ఎన్ని గంటలకు బయలుదేరుతుంది?”<br><sub>What time does the Godavari Express leave Visakhapatnam?</sub> |
| **The operator opens** | The timetable of train 12727 on etrain.info |
| **It finds the proof** | “VISAKHAPATNAM 0 kms” · “17:20 (Day 1)” · “Platform: 8” · “Running Days: Daily”<br><sub>Copied from the page, word for word.</sub> |
| **It answers in Telugu**<br><sub>Here in English</sub> | The Godavari Express (12727) leaves Visakhapatnam at 17:20 (5:20 pm), daily, from platform 8. |
| **Time and cost** | 19.4 seconds to the written answer, and ₹0.23 in estimated Sarvam usage, excluding web search costs |

<sub>Check the current timetable before you travel. <a href="public/report-2026-12-25.json">The original test records</a> and <a href="https://13-234-200-110.sslip.io/#report">our latest test calls</a> include incorrect answers.</sub>

**How to verify a phone callback.** Keep the handset demo’s receipt code private. During the return call, say “received”, “అందింది” or “मिल गया” after hearing the answer. Check the [receipt](https://13-234-200-110.sslip.io/#showcase/handset) within 15 minutes. It distinguishes a connection from a spoken acknowledgment. [See the delivery rules](docs/phone.md#one-time-callback-demonstration).

## What people can ask

<p align="center"><strong>हिन्दी · తెలుగు · தமிழ் · ಕನ್ನಡ · മലയാളം · मराठी · ગુજરાતી · বাংলা · ਪੰਜਾਬੀ · ଓଡ଼ିଆ · English</strong></p>

Choose from 11 languages on the keypad. Telugu, Hindi and English have the most extensive support for spoken numbers and task controls. Coverage varies by language and source.

| Everyday task | Ask in your own words | What the operator does |
| --- | --- | --- |
| **Find a train** | “What’s the first train from Lucknow to Delhi tomorrow morning?” | Checks the [route and timetable](src/operator/between.ts). It can also remind you before departure or [watch for a reported delay](src/operator/journey.ts) on a specific service. |
| **Plan around rain** | “Will it rain in my village tomorrow?” | Looks up a [forecast](src/operator/forecast.ts), identifies the place it used and can watch for a change. |
| **Check prices** | “How much are onions at my mandi?” | Looks for a dated local quote. A state estimate, a national retail average and a wholesale rate have different meanings and units. |
| **Find local services** | “Where’s the nearest hospital?” | Searches for [nearby facilities](src/operator/hospitals.ts). Other lookups cover post offices, PIN codes, village details and Jan Aushadhi stores. |
| **Understand a notice** | “How do I buy urea under the new rules?” | Checks the [national guidance](src/operator/fertilizer.ts) and explains it in Telugu, Hindi or English. Local availability needs a separate check. |
| **Identify a product** | “What is this crop medicine for?” | The [search assistant](src/sarvam/scout.ts) can look for a brand by sound. Confirm the product name against its label. |
| **Track a product** | “Call me when this phone drops below ₹20,000.” | Watches the [exact model and full price](docs/phone.md#when-a-price-falls) for up to 14 days, excluding monthly instalments. |
| **Finish a task** | “Remind me tomorrow at 9 AM to submit my PM-KISAN form.” | Asks about completion. **Done** closes it. **Not yet** requests another reminder in 15 minutes, up to twice within the deadline. |
| **Come back later** | “Call me back in five minutes.” | Schedules [one return attempt](docs/phone.md#understanding-a-scheduled-return-call) to the requesting mobile. On connection the operator asks how it can help. |

### For farmers and cooperatives

**One call can combine weather and price checks.** Open [My tasks on the keypad](https://13-234-200-110.sslip.io/#keypad/te), choose **Watch a mandi price**, or speak to the operator in English, Telugu or Hindi.

> “If there is no rain tomorrow, call me at 6 AM with the tomato price in Madanapalle.”

The operator reads back the market, crop, time and condition. Correct a detail or confirm. Tomorrow it checks the forecast and mandi table in parallel. Only an explicit zero-rain forecast at that market can release the call. If the price is missing or multiple varieties make the answer ambiguous, the operator says so. A missing forecast never counts as zero. This is a forecast, and the actual weather can differ.

| Request | What to expect |
| --- | --- |
| “రేపు వర్షం పడకపోతే ఉదయం 6 గంటలకు కాల్ చేసి టమాటా ధర చెప్పు.” | The operator asks which market to check. Say “మదనపల్లె” and confirm the readback. |
| “Watch local price for onion in Gondal.” | Up to three checks, 30 minutes apart, before 9 PM IST. A unique same-day local wholesale quote can trigger one call. |
| “Cancel market watch.” | Cancels the active market watch for this caller. |

The single-market pilot covers **Madanapalle, Mulakalacheruvu, Chittoor, Tirupati and Gondal** for tomato, onion, potato and brinjal. Same-day price watches can start from 7 AM until 9 PM IST. Tomorrow’s forecast calls use whole hours from 6 through 11 AM IST, with a five-minute delivery window. An exact town match may suggest a supported market in the same state within 100 km straight-line distance. You choose whether to use it. The quoted price is the modal price per quintal from Mandi Bhav India, a third-party source. A regional estimate never substitutes for this local quote.

The browser rings on the same open site, including Home and other tools. A phone request rings the same phone. The [free one-minute example](https://13-234-200-110.sslip.io/#keypad/te/train) uses a saved train answer and places no telephone call.


**From harvest to sale.** [Watch the illustrated example](https://13-234-200-110.sslip.io/#harvest-film) and [try the same decision in the planner](https://13-234-200-110.sslip.io/#harvest). Choose **Try 500 kg of tomatoes** to start without a live call.

1. **Before loading the truck**, compare pickup with two routes. Try a market price and see the most you can spend on freight while meeting your target.
2. **Before travelling**, open the drafted question on the keypad and review it. You choose when to start a live call. If the market lists several grades, the operator can ask which one you mean. Members can also [ask their coordinator for a review](https://13-234-200-110.sslip.io/#cooperative/review).
3. **After selling**, enter the accepted weight, rate and costs. Compare the actual net with the target. Saving is optional and local to the browser. The notebook keeps up to 24 entries and removes entries aged 30 days when opened. Anyone sharing that browser profile can read them.

**“What will I actually take home?”** Start with **Compare mandis** on the [keypad](https://13-234-200-110.sslip.io/#keypad). Give the crop, weight, two to four markets with district and state, truck costs and commission. The operator compares [matching varieties, grades and units](src/operator/markets.ts) on a common market day within three days. If it cannot establish a fair comparison, it explains the gap.

<details>
<summary><strong>Compare pickup, negotiate a fare and get a morning update</strong></summary>

1. **Confirm the buyer’s offer.** Say “Compare pickup at ₹29 per kg with ₹0 deductions.” Check the readback for the entire load. The buyer’s terms come from you.
2. **Test alternatives.** Ask “What should I ask the buyer?”, “What if 5% spoils?” or “కిరాయి ౧౪౦౦ అయితే?” (What if the fare is ₹1,400?). Try **Plan B** if pickup falls through. The [negotiation guide](docs/negotiation.md) shows how to rehearse a counteroffer.
3. **Set a cutoff.** After a fresh comparison, request a minimum advantage and deadline. Add “Call me either way” for a final check 15 minutes before the deadline if the target has yet to be met. Confirm before hanging up. This [pickup alert](docs/pilot.md#try-a-fresh-comparison) uses same-day quotes and allows one phone attempt.
4. **Combine conditions.** Request a [morning brief](docs/farm-plan.md#get-a-combined-update) for one or three mornings. Include weather, a public truck bulletin or a condition such as “Call if the market pays ₹500 more and rain is at most 2 mm.”
5. **Pick up where you left off.** [Save a comparison](docs/phone.md#resume-a-market-comparison) and resume once on the same mobile within ten minutes. The operator retrieves the inputs and checks prices again. A separate [farm profile](docs/pilot.md#voice-shortcuts-for-a-personal-mobile) can remember the village, supported crop and transport cost.
6. **Request one team-funded return call.** [Opt in by voice](docs/phone.md#one-use-sponsored-returns), then call back from the same mobile within 15 minutes. Once connected, hang up silently in under 12 seconds. An unanswered ring alone cannot trigger a return. The team limits attempts to one per caller and three overall per day, subject to the phone budget. Carrier charges may apply.

Market proceeds are estimates. A human still confirms the offer, arranges the truck and agrees to the sale.

</details>

<details>
<summary><strong>Split transport, coordinate with family and compare estimates with sales</strong></summary>

[Try the public fare calculator](https://13-234-200-110.sslip.io/#cooperative). A ₹2,000 truck shared by farmers carrying 500, 700 and 800 kg costs them **₹500, ₹700 and ₹800** respectively.

| With a privately provisioned desk | How it works |
| --- | --- |
| **Shared truck** | A coordinator proposes a route, capacity and fare. Members approve their own shares. Changing the loads resets approvals. |
| **Buyer offers** | A coordinator can publish selected offers and routes to a [public phone bulletin](docs/cooperative.md#public-phone-bulletin). Private membership and loads stay off the bulletin. |
| **Family help** | Members can request help with transport, prices or schemes. The coordinator checks the desk, accepts or declines, and can mark a request done. |
| **Sale review** | Record the accepted weight, rate and deductions. Compare the actual take-home amount with the estimate. Self-reported outcomes stay separate from those a coordinator checked against a receipt. |
| **Sponsored pilot** | A group can set a request allowance and review costs. The desk handles accounting only. It collects no money and books no vehicle. |

[Set up a group](docs/cooperative.md#start-a-pilot) · [Use a private desk by phone](docs/cooperative.md#use-a-private-phone-session) · [Plan a sponsor trial](docs/cooperative.md#review-a-real-sponsor-proposal)

</details>

### For households and shared phones

**“Call Mom and tell her I’ll come home late.”** [Try both sides of Trunk Call Connect](https://13-234-200-110.sslip.io/#connect) in English, Telugu or Hindi. This illustrated practice call stays in the browser. It never uses your microphone, stores a contact or dials a number.

In the **private phone pilot**, both people enrol first. The recipient allows a named sender. The sender confirms the recipient, message, language and timing. The AI announces itself and waits for the recipient to unlock their inbox before reading anything personal. A connected call, an acknowledged message and a reply are three different outcomes.

| Say this after opening Connect | What happens |
| --- | --- |
| “Remember Sita as Mom.” | Creates a private nickname for an enrolled family member after confirmation. |
| “అమ్మకి కాల్ చేసి నేను ఈరోజు ఇంటికి కొంచెం లేట్‌గా వస్తానని చెప్పు.” | Reads back the message before queueing it. Add “Ask for a reply” to request a return call. |
| “Call Dad tomorrow at 7 AM and remind him about the appointment.” | Schedules a notice subject to the recipient’s quiet hours. |
| “If it rains in Hyderabad tomorrow, inform my father before 6 AM.” | Checks a dated forecast and the delivery window. An unavailable source cannot trigger a message. |
| “History” or “Inbox” | Checks delivery progress or reads a private message. “Stop Connect” opts out. |

When a recipient has no valid, unused Connect code, delivery waits for a new code within the delivery window. The private pilot requires in-person verification to renew access. In **History**, ask for **Receipt** to check whether the call connected, the message was opened, the recipient acknowledged it or they replied.

[Private enrolment, consent, delivery limits and examples](docs/connect.md) · [Free Telugu practice](https://13-234-200-110.sslip.io/#connect/te) · [Free Hindi practice](https://13-234-200-110.sslip.io/#connect/hi)

<details>
<summary><strong>Manage reminders, missed calls and private tasks</strong></summary>

- **Slow search.** Accept the callback offer and wait for confirmation before hanging up. A one-time public search stops after two unsuccessful checks and may produce no call. Forms, letters and requests for private details stay on the original call.
- **Schedules.** Daily calls require an explicit request and can run for up to 30 days. Price and weather checks normally run every three hours for up to 14 days. Phone alerts for these conditions ring between 7 AM and 9 PM IST. [See timing and retry rules](docs/phone.md#limits).
- **Reminders.** Use **Snooze** for 5 minutes to 24 hours. Snooze and **Not yet** share a limit of two postponements. Silence schedules no extra reminder.
- **Shared mobile.** Say **“Start private tasks”** at the start of a call. Tasks created in that session need the same mobile and the private task code. The return call uses a generic greeting until you unlock it.
- **Today’s list.** Ask “What do I have to do today?” or “నాకు ఈరోజు ఏమేం పనులు ఉన్నాయి?” on the same phone. Enter your private task code. Use the numbers read aloud. “Complete the first one” or “Postpone the second one until tomorrow at 9 AM” requires confirmation. Original task numbers stay fixed even when the list is filtered.
- **Price corrections.** For supported model-specific alerts, the operator checks the model and amount against the request. An unclear amount needs clarification. A change of topic closes the pending price offer.
- **Missed result.** Say **“I missed your call”**, **“మీ కాల్ మిస్ అయ్యాను”** or **“आपका कॉल छूट गया”**. The [private task menu](docs/phone.md#private-tasks-on-a-shared-phone) supports status, replay, moving eligible reminders, changing a target, cancelling, marking done and forgetting closed tasks.

</details>

<details>
<summary><strong>Read a letter, prepare an application or share a public lookup</strong></summary>

- **Read my letter.** On the web keypad, try a fictional photo or PDF. [Document AI extracts the text](src/letter.ts). The operator explains the request, quotes the deadline and offers a checklist. A reminder requires a matching date excerpt. Check the exact time on the paper.
- **Scheme guides.** [PM-KISAN, crop insurance and Ujjwala](https://13-234-200-110.sslip.io/#schemes) have dated checklists in English, Hindi and Telugu. A saved guide works offline. Calls and original links require a connection.
- **Practice form.** The [sample complaint desk](https://13-234-200-110.sslip.io/#practice) demonstrates form filling and confirmation. Nothing goes to a real agency.
- **Personal browser.** Save or forget language, village, district, state, market and station preferences. Correct a lookup mid-call with “Actually, I meant Guntur.” Review source excerpts, timestamps and callback history on the keypad.
- **Watch together.** Say **“watch code”** on the phone and share the temporary code with a trusted viewer at [Watch a call](https://13-234-200-110.sslip.io/#watch). The [viewer](src/viewing.ts) shows public lookup steps and evidence. It hides private lookups, forms and reminders. Say **“Stop watching”** or hang up to end access.

</details>

## What makes it different

**You can check the answer.** For a web lookup, [code checks quoted text](src/operator/proof.ts) against the opened page. Further checks cover figures, units, place names and how the answer is [spoken](src/operator/spoken.ts). The [evidence panel](src/evidence.ts) distinguishes **Verified**, **Estimate**, **Older information** and **Limited evidence**. A matching quotation can still be misinterpreted. We publish the [mistakes](#results) alongside correct answers.

**You decide what happens next.** Trunk Call asks before [submitting a form](src/operator/gate.ts). Hanging up alone never authorizes a callback. Confirm the request and listen for the scheduled time. Telephone callbacks go only to the Indian mobile that made the request. Browser callbacks require the original tab to stay open.

## Quick answers

| Question | Answer |
| --- | --- |
| **Can I try it without an account?** | The public examples work without signing up. Live requests depend on service availability, rate limits and remaining credits. Private group desks require access from a coordinator or administrator. |
| **Who pays?** | Our team covers live AI usage within [spending limits](src/budget.ts). Normal phone charges may apply. The free demos remain available when the AI budget runs out. |
| **What can it look up?** | [15 built-in starting points](src/operator/sites.ts) include Indian Railways, the India Meteorological Department, Yr, Mandi Bhav India, OpenStreetMap and the practice desk. The operator can also search other public sites. |
| **What happens to my data?** | Sarvam processes speech and may retain provider records. Our server stores callbacks and saved replays. Processed letters stay in memory for 15 minutes. A person using the same browser profile may see task history. [Review the data flow](docs/engineering.md) before sharing a replay. |

## How it works

The phone line and web keypad share an [operator](src/call.ts). It uses a dedicated reader for familiar tasks and a Playwright browser for other public pages. The [scheduler](src/watch.ts) keeps working after an agreed handoff.

<img src="docs/media/how-it-works.svg" width="100%" alt="During the call: the caller speaks, Sarvam voice turns it into text, the operator plans with Sarvam 105B, a real browser opens the website, and a proof check asks if every quote is on the page. If yes, the caller hears the answer. If no, the operator says so. After the call: the saved task is checked again when it is due, and the phone rings.">

<details>
<summary><strong>Follow a request through the code</strong></summary>

| Stage | Where it happens |
| --- | --- |
| **Listen** | The [phone line](src/phone.ts) or the [web call](src/server.ts) passes on each sentence. [Turn handling](src/turn-taking.ts) joins sentences that were cut in half and keeps a new question apart from the last one. |
| **Plan** | The [operator](src/call.ts) chooses whether to look up a fact, compare options, set a reminder, watch a condition or fill a form. It treats page content as data. |
| **Look up** | Readers for [trains](src/operator/trains.ts), [weather](src/operator/forecast.ts), [prices](src/operator/prices.ts) and [hospitals](src/operator/hospitals.ts) go straight to the right page. For everything else, a [search agent](src/sarvam/scout.ts) finds pages and [a real browser](src/operator/browser.ts) opens them. |
| **Prove** | [Evidence checks](src/operator/proof.ts) compare quotes and figures with the page. The [spoken words](src/operator/spoken.ts) are checked against the proven answer once more. |
| **Follow through** | The [scheduler](src/watch.ts) keeps agreed tasks in [SQLite](src/store.ts), and the [exchange](src/exchange.ts) rings the same phone or browser again. |

</details>

## Built on Sarvam

The app integrates ten Sarvam products. We use Dubbing separately for the walkthroughs. Each task uses only the services it needs.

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

## Results

**What we measured.** The clock starts at the end of each synthetic question and stops at the final written response. These timings exclude voice playback and the phone network. The [report card](docs/report-card.md) identifies the build, grading method and individual failures.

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

[Review the test calls](https://13-234-200-110.sslip.io/#report) · [Questions](evals/questions.ts) · [Grading rules](evals/grade.ts) · [Raw records](public/report.json)

<details>
<summary><strong>What we check before release</strong></summary>

Run `npm run verify` without API keys. It runs the [test suite](test), 660 [language checks](evals/offline.ts), 793 [price and deadline cases](evals/pilot.ts), and a [review of past mistakes](evals/audit.ts). GitHub runs these checks on Node.js 24 and 26.

The [reliability checks](evals/reliability.ts) add 12,736 generated cases. They cover every minute of the next day in India, spoken requests and refusals written in three scripts, similar requests with different times, and retail prices beside wholesale figures. [Simulated calls](test/phone-load.test.ts) also check overlapping conversations and a server restart during a callback. These checks measure how the code handles text and stored tasks. [Handset measurements](docs/phone.md#measuring-a-response) are separate.

</details>

The release checks also run **2,160 multi-turn scheduling scenarios** in three languages, with confirmations, refusals, questions, timeouts, corrections and subject changes. The price tests cover 1,800 spoken number conversions. These generated checks measure code behavior. Handset performance and recognition of new voices need separate measurements. [See the offline scenarios](evals/journeys.ts).

### From a test call to a field trial

The [independent review protocol](docs/blind-pilot.md) lets two reviewers grade consented trials separately. It reports disagreements and missing observations alongside aggregate outcomes. The local tool has no upload or publication step.

The [field kit](docs/field-tests.md) gives an observer three tasks to try with each consenting participant. Can someone compare markets independently, explain which option pays more and acknowledge a real callback? Time the first useful **spoken** answer. Keep failures and assisted attempts in the record.

[Try a free task or discuss a pilot](https://13-234-200-110.sslip.io/#field/participate) · [Record a private trial](https://13-234-200-110.sslip.io/#field) · [See reviewed outcomes](https://13-234-200-110.sslip.io/#report/field) · [Check phone response times](docs/phone.md#measuring-a-response)

Practice runs and personal notebook entries stay out of public results. The report shows confirmed completions, source checks, response times and cost per completion only when enough eligible observations support each measure.

## Limits we know about

- **Field evidence.** We have no independent study of real callers or evidence that a sponsor will pay yet. The field kit and cost calculator are tools for testing those questions.
- **Handset delivery.** In an earlier test the listener reported hearing “5:20 PM”. The server recorded a connection without a spoken acknowledgment. A single call cannot establish a delivery rate.
- **Speech coverage.** Eight languages still need a native-speaker check on the phone. The operator spells out numbers in Telugu, Hindi and English. It splits long prices into shorter parts in the other eight.
- **Source quality.** Mandi lookups often start with third-party data. An operator can [review and import official reports](docs/pilot.md#review-an-official-daily-report) for matching dates and grades. Some public sites block cloud access. Check the date and location before travelling.
- **Sensitive requests.** The operator refuses payments and stops at protected steps such as CAPTCHAs. Never share passwords, bank details or one-time passwords. Trunk Call cannot provide emergency assistance.

## Run it yourself

Use [Node.js 24 or newer](https://nodejs.org/). You can run the examples, film and browser callback without an API key.

```bash
git clone https://github.com/JakkulaVeerababu/trunk-call.git
cd trunk-call
npm ci
npm run setup
npm start
```

Setup downloads Chromium. On Linux, install its system dependencies with `npx playwright install-deps chromium` if needed. Open the [local demo](http://127.0.0.1:8787/#decision) or [test the browser ring](http://127.0.0.1:8787/keypad.html?lang=te&sample=train#tasks).

| Next step | How |
| --- | --- |
| **Check the build** | Run `npm run verify` for types, lint, tests and offline evaluations. Run `npm run test:callback` for an isolated browser test that waits a full minute. Both work without credits. |
| **Make live web calls** | Copy [`.env.example`](.env.example) to `.env`, set `SARVAM_API_KEY` and restart. Live calls use credits. The first general web search can create a `trunk-call-scout` agent in your account. |
| **Connect a telephone line** | Follow the [phone guide](docs/phone.md) to configure Voice Agents, callback permissions and the return number. |
| **Operate a deployment** | Review [access and spending controls](docs/server.md), [backup and recovery](docs/recovery.md) and the [engineering guide](docs/engineering.md) before exposing a server. |

<details>
<summary><strong>Find your way around the code</strong></summary>

| Folder | What is inside |
| --- | --- |
| [`src/`](src) | The operator, the phone line, the scheduler and the server |
| [`src/operator/`](src/operator) | Website readers, proof checks and price comparisons |
| [`src/sarvam/`](src/sarvam) | One small client for each Sarvam product |
| [`public/`](public) | The web keypad, demos and saved results, in plain HTML, CSS and JavaScript |
| [`test/`](test) and [`evals/`](evals) | Tests without credits, and the graded test calls |
| [`docs/`](docs/README.md) | Guides for phone setup, servers, farmers and field tests |
| [`deploy/`](deploy) | Scripts that install and update a server |

The app uses [Playwright](https://playwright.dev/) for the browser and [ws](https://github.com/websockets/ws) for live audio.

</details>

## Help, security and license

[Report a problem](https://github.com/JakkulaVeerababu/trunk-call/issues/new/choose) with invented names and numbers. Read [how to contribute](CONTRIBUTING.md), or report a weakness [in private](SECURITY.md).

The code is free to use under the [MIT license](LICENSE). The fonts keep [their own licenses](public/fonts).

<p align="center">
  <a href="https://13-234-200-110.sslip.io/"><strong>One call. One less task.</strong></a>
</p>
