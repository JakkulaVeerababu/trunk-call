# Trunk Call field tests

A useful demo starts with a task the caller can finish. Show the source, leave the line, and let the return call demonstrate the outcome.

## Invite a volunteer or sponsor

[Try a free task](https://13-234-200-110.sslip.io/field.html#participate) opens a choice of two practice activities. Visitors can also choose a short message to copy into a private conversation with the person who invited them. The page collects no sign-ups, sends no messages and gives no permission to call. Keep personal information out of public channels. Get separate informed consent for the study, any actual callback and any public aggregate.

## Run a private study

Open the [field recorder](https://13-234-200-110.sslip.io/field.html#study-setup) in one browser. Expand **Private study** and choose **Start private study** once. A study has ten random participant IDs. The browser assigns three unique trial IDs per person. No call or upload starts here.

1. Explain what the observer records, that calls may use credits and normal phone charges, and that participation is optional. Ask separately for permission to receive a callback. Skip anyone who declines. Do not store names, mobile numbers, receipt codes, identity documents, recordings or transcripts.
2. Have the caller compare the same grade and load at two markets. Write down the time from the end of their question to the first progress audio and to the first useful answer. Check the quote date, units and calculation independently. A missing price is an incomplete observation.
3. Give the same caller a pickup offer and actual deductions. Ask which option leaves more money and why. Record whether they can explain the answer in their own words. Do not coach them during an independent attempt.
4. After specific permission, let the caller request a handset callback. A confirmed receipt requires the recipient to acknowledge hearing it. Record a missed call or disconnect as observed. Never count a browser rehearsal as a handset result.
5. Save the private JSON file after each person. On return, load the latest file under **Resume private file**. Withdrawal erases observations for that participant in this tab. Replace or remove your earlier saved copies too. Keep the file outside the repository and delete it when the agreed review finishes.

Run `node scripts/field-cohort.ts --pilot /path/to/private-field-study.json` for an aggregate review on the operator's device. This format cannot be sent through the publication command. The internal targets are 28 independent completions and 28 correct explanations out of 30, 10 acknowledged callbacks out of 10, all 20 calculations checked with zero errors and a median useful reply within 10 seconds with at least 24 timings. Ten successful callbacks cannot establish a population-wide delivery rate. Keep slow and failed attempts in the study. Report the number of missing timings and reasons separately.

### Plan a sponsor budget

Open **Review private results** for timing coverage and charges. **Plan a sponsor budget** compares a proposed budget with the provider cost for a requested number of confirmed tasks. It waits for all 30 observations, 30 checked charges including failed tasks, and five confirmed completions. It multiplies total charges by the requested count, divides by observed confirmed completions and rounds up once to the next paisa. This assumes the same task mix, prices and failure rate. Review the actual study targets and any overhead separately. The calculator saves neither input. Review a genuine proposal through the [cooperative desk](cooperative.md#review-a-real-sponsor-proposal).

## December 27 release checks

Try the [market decision demo](https://13-234-200-110.sslip.io/#decision) first. Choose ₹500, confirm and answer the browser ring. Open the arithmetic. Repeat with ₹800, then with unavailable prices. The demo uses sample prices, a fast clock and saved Sarvam Bulbul speech. If the audio cannot play, the answer stays readable.

| Test | Observed locally | What it establishes |
| --- | --- | --- |
| 500 kg of tomatoes, ₹29/kg pickup, 2% commission and ₹1,400 freight | At ₹33/kg the market leads by ₹270. At ₹34/kg it leads by ₹760. | The ₹500 target rings early. A ₹800 target produces a ₹40 shortfall at the final check. |
| Unavailable final quote | No price, no comparison and one unknown-result update | The earlier price is withheld. |
| Private phone scenario using simulated provider events | Created a PM-KISAN reminder, missed the callback and accessed the saved result on the same number using its code | The initial greeting hides the task. A different mobile or a different group code cannot read it. |
| Delayed timetable lookup, three simulated lines | Operator text dispatched after 682 ms in English, 666 ms in Telugu and 664 ms in Hindi in one run | Time from supplying the text to the first progress event. This excludes speech recognition, synthesis, telephone delivery and time to the final answer. |
| Thirty simultaneous requests for the same fixed phrase | One simulated synthesis operation | A shared greeting can be reused. Personal replies are excluded. |
| Isolated browser timer with a real clock | Rang after 64.4 s in one run. Played the saved Telugu answer. Completion survived reload. | Server scheduling, browser playback and task history work together. |

Run the focused tests from the repository root with Node.js and Chromium installed.

```bash
node --test test/decision-demo.test.ts test/decision-browser.test.ts test/offer.test.ts test/private-tasks.test.ts test/responsiveness.test.ts test/farm-pickup.test.ts test/desk.test.ts
npm run test:callback
```

No paid handset test was performed for this release. The earlier connected handset test in the film predates these changes. A live pilot should measure the time from the end of speech to the first **audible** reply, the accuracy of spoken code recognition and the percentage of callbacks actually acknowledged.

## Publish reviewed participant outcomes

[The field recorder](https://13-234-200-110.sslip.io/field.html) keeps observations in memory. Obtain consent for measurement, then separate consent to include an observation in public totals. Log one attempt per volunteer, including failures. Export the private JSON for each live channel before closing the tab. Practice runs are ineligible.

1. Start the observer timer as soon as the participant finishes their question. Tap **Heard first audio** for the first audible response including a progress prompt. Tap **Heard answer** when useful information starts. If the answer is also the first audio, tap only **Heard answer**. These timings include the observer's reaction time. No microphone is used.
2. For a disconnection, select the furthest observed stage and leave unavailable timings empty. Count a spoken acknowledgment of a callback separately from the participant confirming their task was completed. Ask whether the task was completed and record the response when available.
3. Enter a charge only when the provider has itemised that exact task, including any callback. Check it against the receipt before ticking the box. Never enter an installation-wide budget, an estimated cost or a receipt number. An empty field means unknown and is excluded from the mean. The software records the observer’s attestation and cannot independently verify a receipt.

Review the files offline. Check that the attempts came from different people and that none are synthetic or repeated. The software checks fields, consent flags and duplicate files. Identity, consent and partial overlap require human review. Preview eligible aggregates without changing any server files.

~~~sh
node scripts/field-cohort.ts --preview /private/handset.json /private/web.json
~~~

After review and permission to publish, run the following as the web service account on the private server.

```sh
node scripts/field-cohort.ts --reviewed /private/handset.json /private/web.json
```

This replaces the complete cohort. Supply at least five consented attempts. Keep the private files outside the public directory. Correct or withdraw results by replacing the cohort, or remove the private `data/field-cohort.json` file to stop publication. No automatic upload or public write endpoint exists.

[The outcomes panel](https://13-234-200-110.sslip.io/report.html#field) reports aggregate independence, assistance, unsuccessful attempts, answered calls, acknowledgements, checked source matches and median wait. Five measured replies are required for timing. A blank cohort has no implied accuracy or user count. The archived synthetic tests remain separate.

Additional metrics appear after five observations using the new form. The median to first audio, participant confirmation rate and mean itemised charge each require at least five corresponding measurements. Earlier exports remain eligible for the original summary only. No public API accepts field observations.

### Interpret the impact panel

- After five participant responses, the dashboard counts a confirmed completion only when the observer saw success and the participant confirmed it. Every requested callback also needs acknowledgment. Independent means unaided. The source-matched figures additionally require the observer to check the answer against the source. These are observer reports without an external audit.
- First audio includes progress prompts. Useful reply measures the first answer on confirmed tasks. Only positive intervals enter the panel, with at least five timings for a median and twenty for a nearest-rank P95. The separate all-reply median includes incorrect answers. Missing times stay visible in coverage counts.
- Cost per confirmed task divides all itemised charges, including failures, by confirmed completions. The handset figure restricts both counts to phone callback requests and requires at least five participant responses in that group. Each cost needs all charges in that group and at least five confirmed completions. An older export without charges prevents a complete cost calculation. A recorded zero means the provider itemised a free attempt.

## Three minutes at the keypad

Use the [local setup](../README.md#run-it-yourself) for the current build. Start with a fresh browser profile and select **Open keypad** on the home page. The callback and recorded call review work without a Sarvam key. Live conversation, web lookups and document reading use credits.

| Time | Presenter | What the audience can verify |
| --- | --- | --- |
| 0–15 s | Select **Ring me in 1 min**. Reload the tab. | The server still knows when to call. Keep this tab open and off a live call. |
| 15–55 s | Open **Compare mandis**. Try 500 kg of tomatoes, two different markets and a trip cost and commission for each. Review the question without sending it. | The caller can change every assumption before a lookup. A zero charge must be explicit. |
| 55–90 s | Return to the keypad. Answer the callback and open its timeline. Select **Mark done**, then **History**. | A ring, an answer and completion are three separate events. The scheduler checks every five seconds. Browser audio depends on device and tab permissions. |
| 90–150 s | With a configured key, send the comparison. Otherwise open **Report card** in a second tab and expand a price flag. | Show the sources and the unit. A market price and a retail range can occur on the same row. A refused comparison is a valid outcome when sources disagree. |
| 150–180 s | With a key, show a second task, or open the saved English or Telugu example in the [README](../README.md). | Label each result as live, recorded or simulated. Show the actual source date before discussing any price or timetable. |

The demo callback tests browser scheduling. It does not place a telephone call or exercise speech recognition. Its timings depend on an active tab and server.

## Reproducible checks

Run these commands in a checkout with dependencies installed. No provider credentials are needed.

| Command | Evidence |
| --- | --- |
| `npm run check` | Type checking for the application, tests and evaluation tools. |
| `npm test` | Local browser fixtures, simulated provider responses, microphone processing, document checks, scripted calls and callback state transitions. |
| `npm run test:callback` | An isolated copy of the server on loopback with no existing schedules or keys. Chromium waits for a real one-minute timer, answers the ring, confirms the task and verifies the report. |
| `npm run eval:offline` | A fixed regression matrix using public question text and synthetic variations. |
| `npm run eval:pilot` | 793 offline cases for prices, deadlines, consent, units and cache expiry. |
| `npm run eval:audit` | Rechecks the saved English market answers against the quoted table columns. It leaves the [source report](../public/report.json) untouched. Add `-- report-2026-12-25.json` for the first run. |

The [offline matrix](../evals/offline.ts) checks 110 recorded question stems, 110 privacy variations, 110 noisy text variations and 55 each for mixed language, place ambiguity, callback timing, documents, consent and failures. Its 660 cases use text and controlled outcomes. They do not measure accent recognition, end-to-end call accuracy or live site reliability.

The [price audit](../evals/audit.ts) of the [records of 25 December 2026](../public/report-2026-12-25.json) flags entries **2, 12, 13, 32, 42 and 72**, counting from one. All six were graded correct in the original 110-call run. In entry 12, for example, the answer called ₹32/kg a retail price even though the quoted retail range was ₹35–42/kg. The new check distinguishes the two columns. Only 21 records in this snapshot have recognized vegetable or mandi source markers.

## What to test with a live line

Use a consenting tester and a separate test number. Use fictional names and notices. Set daily spending and ring limits first. A model response or a saved schedule alone cannot demonstrate that a person received the callback.

| Situation | Pass condition |
| --- | --- |
| A caller changes a town during a search | The previous audio stops. No answer for the superseded town arrives later. Repeat with background conversation and a language switch. |
| A caller hangs up during a public search | The caller receives an answer with evidence or an honest failure. No personal form is resumed in the background. |
| Two mandis differ in date or grade | The operator withholds a ranking until comparable data is available. Independently check the arithmetic in paise. |
| A train crosses midnight | Use the boarding date for a scheduled departure. Supply the origin date for a live delay. A different day's report must leave the alert pending. |
| A notice contains two dates | Inspect the quoted deadline and checklist against the paper. A missing or ambiguous date excerpt cannot create a one-click reminder. The app uses 18:00 IST as its scheduling cutoff for a date. Check actual closing hours separately. |
| A caller declines the practice form | No submission or automatic retry follows. A lost connection must not grant consent. |
| A phone is shared or a call is missed | No prior conversation is disclosed after the missed call ends. The reminder remains outstanding. Only an explicit acknowledgment marks completion. |

For each trial, record a random case ID, language, task, device, noise condition, source and date, elapsed time to first useful answer, ring time, acknowledgment, and any error. Have a fluent reviewer compare the spoken answer with the source. Track wrong answers, honest refusals and failures separately. Keep phone numbers, uploaded letters and credentials out of the public evidence.
