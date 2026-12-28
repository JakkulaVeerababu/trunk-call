<h1 align="center"><img src="public/illustrations/mark.svg" width="56" height="56" alt=""><br>Trunk Call</h1>

<p align="center">
  <strong>Everyday internet tasks, done by one phone call from a basic phone.</strong><br>
  Say what you need in one of 11 languages. An AI operator opens real websites,<br>
  checks its answer against the page, and calls you back when the task takes time.
</p>

<p align="center">
  <a href="https://13-234-200-110.sslip.io/"><strong>Open the live app</strong></a>
  &nbsp;·&nbsp;
  <a href="https://13-234-200-110.sslip.io/story.html"><strong>Watch the 1-minute film</strong></a>
  &nbsp;·&nbsp;
  <a href="#run-it-yourself"><strong>Run it yourself</strong></a>
</p>

<p align="center">
  <a href="https://github.com/JakkulaVeerababu/trunk-call/actions/workflows/ci.yml"><img src="https://github.com/JakkulaVeerababu/trunk-call/actions/workflows/ci.yml/badge.svg?branch=main" alt="Automatic checks on the main branch"></a>
  <img src="https://img.shields.io/badge/Node.js-24_and_26-162541" alt="Tested on Node.js 24 and 26">
  <img src="https://img.shields.io/badge/languages-11-e8622a" alt="11 languages">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-ffce65" alt="MIT license"></a>
</p>

People put a task off when it needs a website they cannot open, read or type into. With Trunk Call they say it once, on any phone, and hang up. The operator does the browsing and rings back. In India, a trunk call was a long-distance call that an operator connected for you. This operator connects you to the internet.

<a href="https://13-234-200-110.sslip.io/"><img src="docs/media/trunk-call-home.png" width="100%" alt="The Trunk Call home page. A keypad phone greets the caller in Telugu while a train crosses farmland at sunrise."></a>

<p align="center">
  <strong>Sarvam Year-End Hackathon 2026</strong> · Track: Stop&nbsp;Procrastinating · Team ELITE&nbsp;FORCES<br>
  <sub><a href="#one-call-start-to-finish">One call</a> · <a href="#try-it-now">Try it now</a> · <a href="#quick-answers">Quick answers</a> · <a href="#how-it-works">How it works</a> · <a href="#built-on-sarvam">Built on Sarvam</a> · <a href="#results">Results</a> · <a href="#limits-we-know-about">Limits</a></sub>
</p>

## One call, start to finish

<a href="https://13-234-200-110.sslip.io/story.html"><img src="docs/media/trunk-call.gif" width="100%" alt="A caller asks in Telugu when the Godavari Express leaves. The task is saved, the browser phone rings by itself, and the answer is 5:20 PM."></a>

<p align="center"><sub>Scenes from <a href="https://13-234-200-110.sslip.io/story.html">our film</a>, with sound and captions in English and Telugu. Synthetic voices, a saved timetable and a shortened wait.</sub></p>

The film shows the callback. This table shows the lookup, in one of the 110 test calls we saved on 25 December 2026. A computer voice asks, and the website is live.

| | |
| --- | --- |
| **The caller asks** | “గోదావరి ఎక్స్‌ప్రెస్ విశాఖపట్నం నుంచి ఎన్ని గంటలకు బయలుదేరుతుంది?”<br><sub>What time does the Godavari Express leave Visakhapatnam?</sub> |
| **The operator opens** | The timetable of train 12727 on etrain.info |
| **It finds the proof** | “VISAKHAPATNAM 0 kms” · “17:20 (Day 1)” · “Platform: 8” · “Running Days: Daily”<br><sub>Copied from the page, word for word.</sub> |
| **It answers in Telugu**<br><sub>Here in English</sub> | The Godavari Express (12727) leaves Visakhapatnam at 17:20 (5:20 pm), daily, from platform 8. |
| **Time and cost** | 19.4 seconds to the written answer, and ₹0.23 of Sarvam credits without web searches |

<sub>Check the current timetable before you travel. <a href="public/report-2026-12-25.json">The records of that day</a> and <a href="https://13-234-200-110.sslip.io/report.html">our latest test calls</a> are public, the wrong ones too.</sub>

## What makes it different

| | |
| --- | --- |
| **Any phone will do** | A voice call is enough. The caller needs no smartphone, app, typing or mobile data. |
| **It works after you hang up** | It keeps watching a price, a train or the weather, and [rings you](src/watch.ts) when it matters. |
| **No proof, no answer** | Every quoted piece must be on the opened page, word for word. [Code checks that](src/operator/proof.ts), not a model. Without proof, the operator says that it could not find out. This stops invented quotes, but not every mistake, so we [publish the wrong answers too](#results). |
| **It asks first** | It rings only the number that asked for it, and sends no form [without a clear yes](src/operator/gate.ts). It never asks for passwords, card numbers or one-time codes. |
| **Private on a shared phone** | Say “Start private tasks” first. [Those callbacks](docs/phone.md#private-tasks-on-a-shared-phone) then need a code before any detail is spoken. |

## Try it now

| Try this | What is real | You need |
| --- | --- | --- |
| **[Decide where to sell your tomatoes](https://13-234-200-110.sslip.io/#decision)**<br>Set a target and confirm. The page rings you with the result. 30 seconds. | The comparison is our real code. The prices are samples, and the clock runs fast. | Nothing |
| **[Get a callback in your browser](https://13-234-200-110.sslip.io/keypad.html?lang=te&sample=train#tasks)**<br>Choose **Ring me in 1 min** and keep the tab open. | The timer and the ring are real. The train answer was saved on 25 December. | Nothing |
| **[Hear a Telugu call](https://13-234-200-110.sslip.io/showcase.html)**<br>The question and the answer, next to the timetable. 1 minute. | A saved example with two computer voices. | Sound |
| **[Ask your own question](https://13-234-200-110.sslip.io/keypad.html)**<br>Press **Call** and speak, or press <kbd>#</kbd> to type. 1 minute. | **All of it.** Live Sarvam models and live websites. | A microphone or a keyboard. Uses our shared credits. |
| **[Let it ring your own phone](https://13-234-200-110.sslip.io/showcase.html#handset)**<br>Call the line, say “Callback demo” and agree to one call. 3 minutes. | The phone call and the callback are real. The train answer is saved. | The dial-in number. Judges find it in our submission notes. |

## Quick answers

| | |
| --- | --- |
| **Is it live?** | Yes. The web app and the phone line run on our server. We do not print the phone number here, because every call spends our credits. |
| **Why not a chat app?** | A chat app needs a smartphone, mobile data, and somebody who can read and type. Trunk Call needs only a voice, and it rings back when the task is done. |
| **Who pays?** | Today our team pays for the AI, up to a [daily limit](src/budget.ts). The caller pays only the normal price of a phone call. A cooperative can [cover the requests of its members](docs/cooperative.md), but nobody has paid for this yet. |

## What people can ask

| They say | Trunk Call does |
| --- | --- |
| “What is the first train from Lucknow to Delhi tomorrow morning?” | Reads the [timetable](src/operator/between.ts) for that route and day. It can also [ring if a train runs late](src/operator/journey.ts). |
| “Call me either way before 10 AM. Is the mandi worth the trip?” | [Compares both offers](src/operator/offer.ts) after transport and commission, watches the price, and rings with the result. |
| “Call me when this phone drops below ₹20,000.” | Checks the full price of that exact model [for up to 14 days](docs/phone.md#when-a-price-falls). |
| “Remind me tomorrow at 9 AM to submit my PM-KISAN form.” | Rings at 9. **Done** closes it, and **Not yet** brings another call in 15 minutes, twice at most. |
| “How do I buy urea under the new rules?” | Checks the [Department of Fertilizers notice](https://www.pib.gov.in/PressReleaseIframePage.aspx?PRID=2353304&lang=2&reg=3) and explains the national booking process in Telugu, Hindi or English. The caller still needs to confirm local availability. |
| “Call me back in five minutes.” | [Saves one callback](src/phone-time.ts), reads the time back and opens the return call by asking how it can help. |
| “What is this crop medicine for?” | [Finds the brand by its sound](src/sarvam/scout.ts), even when it was misheard, and says which product the answer is about. |
| “What do I have to do about this letter?” | On the web keypad, [reads a photo or PDF](src/letter.ts) of the letter and can remind you before its deadline. |

**One example: is the market worth the trip?** A farmer has 500 kg of tomatoes. A buyer offers ₹29/kg at the farm. The market pays ₹34/kg, minus a 2% commission and the truck. With a truck for ₹1,400, the market pays ₹760 more. With a truck for ₹2,200, the farm pays ₹40 more. [See every step](docs/farm-plan.md#the-sample-trip-step-by-step).

<a href="https://13-234-200-110.sslip.io/#decision"><img src="docs/media/market-decision.png" width="100%" alt="The tomato demo with sample prices. The market reached the target of ₹500 extra, so the page rings. After changing the truck to ₹2,200, selling at the farm pays ₹40 more."></a>

<p align="center"><strong>हिन्दी · తెలుగు · தமிழ் · ಕನ್ನಡ · മലയാളം · मराठी · ગુજરાતી · বাংলা · ਪੰਜਾਬੀ · ଓଡ଼ିଆ · English</strong></p>

## How it works

A phone call and a web call reach the same [operator](src/call.ts). It plans with Sarvam 105B. When it reads a fact on a website, code checks the quote against the page before the caller hears the answer.

<img src="docs/media/how-it-works.svg" width="100%" alt="During the call: the caller speaks, Sarvam voice turns it into text, the operator plans with Sarvam 105B, a real browser opens the website, and a proof check asks if every quote is on the page. If yes, the caller hears the answer. If no, the operator says so. After the call: the saved task is checked again when it is due, and the phone rings.">

<details>
<summary><strong>Follow a request through the code</strong></summary>

| Stage | Where it happens |
| --- | --- |
| **Listen** | The [phone line](src/phone.ts) or the [web call](src/server.ts) passes on each sentence. [Turn handling](src/turn-taking.ts) joins sentences that were cut in half and keeps a new question apart from the last one. |
| **Plan** | The [operator](src/call.ts) picks a tool: look up, compare, remind, watch, fill in a form. Page text never gives it instructions. |
| **Look up** | Readers for [trains](src/operator/trains.ts), [weather](src/operator/forecast.ts), [prices](src/operator/prices.ts) and [hospitals](src/operator/hospitals.ts) go straight to the right page. For everything else, a [search agent](src/sarvam/scout.ts) finds pages and [a real browser](src/operator/browser.ts) opens them. |
| **Prove** | [Evidence checks](src/operator/proof.ts) compare quotes and figures with the page. The [spoken words](src/operator/spoken.ts) are checked against the proven answer once more. |
| **Follow through** | The [scheduler](src/watch.ts) keeps agreed tasks in [SQLite](src/store.ts), and the [exchange](src/exchange.ts) rings the same phone or browser again. |

</details>

## Built on Sarvam

Ten Sarvam products do a clear job inside the app. The eleventh, Dubbing, translates our walkthrough video.

| Sarvam product | Its job here | Code |
| --- | --- | --- |
| **Voice Agents** | Answers the phone line and places the calls back | [phone.ts](src/phone.ts) |
| **Saaras** | Turns live speech into text on web calls, mixed languages included | [speech.ts](src/sarvam/speech.ts) |
| **Bulbul** | Speaks every reply on web calls | [speech.ts](src/sarvam/speech.ts) |
| **Sarvam 105B** | Understands the caller, picks the tool and words the answer | [call.ts](src/call.ts) |
| **Managed Agents** | Searches the web for pages worth opening | [scout.ts](src/sarvam/scout.ts) |
| **Token Factory** | GLM and Gemma, hosted by Sarvam, read pages and screenshots | [navigator.ts](src/operator/navigator.ts) |
| **Prism** | Yes-or-no judgement: does the quote support the answer, is this question private? | [prism.ts](src/sarvam/prism.ts) |
| **Mayura** | Translates questions and proven answers | [text.ts](src/sarvam/text.ts) |
| **Document AI** | Reads letters and notices | [document.ts](src/sarvam/document.ts) |
| **Dictate** | Turns a spoken answer into the one value that a form needs | [dictate.ts](src/sarvam/dictate.ts) |
| **Dubbing** | Makes the [Telugu](docs/media/proof-te.mp4) and [Hindi](docs/media/proof-hi.mp4) versions of our [walkthrough](docs/media/proof-en.mp4) | [dubbing.ts](src/sarvam/dubbing.ts) |

## Results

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

[Open every call](https://13-234-200-110.sslip.io/report.html) · [Method and mistakes](docs/report-card.md) · [Questions](evals/questions.ts) · [Grading rules](evals/grade.ts), stricter than on 25 December · [Raw records](public/report.json)

**What we check before release**

Run `npm run verify` without API keys. It runs the [test suite](test), 660 [language checks](evals/offline.ts), 793 [price and deadline cases](evals/pilot.ts), and a [review of past mistakes](evals/audit.ts). GitHub runs these checks on Node.js 24 and 26.

The [reliability checks](evals/reliability.ts) add 12,736 generated cases. They cover every minute of the next day in India, spoken requests and refusals written in three scripts, similar requests with different times, and retail prices beside wholesale figures. [Simulated calls](test/phone-load.test.ts) also check overlapping conversations and a server restart during a callback. These checks measure how the code handles text and stored tasks. [Handset measurements](docs/phone.md#measuring-a-response) are separate.

## Limits we know about

- **No independent field study yet.** Our results come from synthetic callers. The [study kit](docs/field-tests.md) is ready, and the [public page](https://13-234-200-110.sslip.io/report.html#field) stays empty until real people have agreed to share theirs.
- **Callbacks to a real phone need more tests.** In one test a real phone rang and the listener heard “5:20 PM”. Our server could only record that the call connected, not that the answer was heard. We made this test before our latest changes.
- **Eight languages still need a native check on the phone.** In Telugu, Hindi and English we write every number in words before the voice reads it. In the other eight we only split long prices, such as “69 thousand 999”, so there are fewer digits to get wrong.
- **Many market prices come from non-government websites.** The operator names its source. An [official export](docs/pilot.md#review-an-official-daily-report) can confirm a price.
- **Some websites refuse robots or cloud servers.** We respect that, so a few questions stay unanswered.
- **Cost is capped.** Each server stops taking paid calls at a [daily limit](src/budget.ts). The free demos keep working.

**Your data.** Sarvam turns your voice into text. Saved callbacks stay in files on our server. Letters go to Document AI, and our server keeps them in memory for 15 minutes. Never say a password, a bank detail or a one-time code on a call.

This is not an emergency service. In an emergency in India, call 112.

## Run it yourself

You need [Node.js 24 or newer](https://nodejs.org/). The demos, the film and the browser callback work without any key.

```bash
git clone https://github.com/JakkulaVeerababu/trunk-call.git
cd trunk-call
npm ci
npm run setup           # downloads Chromium
cp .env.example .env    # PowerShell: Copy-Item .env.example .env
npm start
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787/#decision). On Linux, run `npx playwright install-deps chromium` once.

| Next step | How |
| --- | --- |
| **Make live web calls** | Put your `SARVAM_API_KEY` in `.env` and restart. Calls use your credits, and the first web search creates a `trunk-call-scout` agent in your account. |
| **Connect a phone number** | Follow the [phone guide](docs/phone.md). |
| **Keep it running day and night** | Follow the [server guide](docs/server.md). One small server is enough. |
| **Check everything** | `npm run verify` runs the types, the linter, every test and the offline checks in about two minutes. `npm run test:callback` waits for a real one-minute callback. |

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

The app has two dependencies: [Playwright](https://playwright.dev/) for the browser and [ws](https://github.com/websockets/ws) for live audio.

</details>

## Help, security and license

[Report a problem](https://github.com/JakkulaVeerababu/trunk-call/issues/new/choose) with invented names and numbers. Read [how to contribute](CONTRIBUTING.md), or report a weakness [in private](SECURITY.md).

The code is free to use under the [MIT license](LICENSE). The fonts keep [their own licenses](public/fonts).

<p align="center">
  <a href="https://13-234-200-110.sslip.io/"><strong>One call. One less task.</strong></a>
</p>
