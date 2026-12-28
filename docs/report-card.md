# Report card

110 test calls on 28 December 2026, ten in each of 11 languages. These are synthetic calls to the build of that day (`1f84987`). Bulbul speaks each question into the operator. Saaras, 105B, live websites and the proof check then work as in a real call. The test stops at the text of the answer: nothing is played aloud, no phone line is used, and a saved callback is cancelled before it rings.

**104 right, 2 without an answer, 4 wrong.** All calls together used about ₹24.19 of Sarvam credits, with web searches at an estimated ₹1.75 each. The voices of the test callers were recorded in an earlier run and used again.

No person outside the team has marked these calls.

| Language | Calls | Right | No answer | Wrong | Usual wait |
|---|---|---|---|---|---|
| Hindi | 10 | 10 | 0 | 0 | 7 s |
| Telugu | 10 | 10 | 0 | 0 | 6 s |
| Tamil | 10 | 9 | 1 | 0 | 7 s |
| Kannada | 10 | 10 | 0 | 0 | 7 s |
| Malayalam | 10 | 10 | 0 | 0 | 9 s |
| Marathi | 10 | 8 | 1 | 1 | 8 s |
| Gujarati | 10 | 9 | 0 | 1 | 6 s |
| Bengali | 10 | 10 | 0 | 0 | 7 s |
| Punjabi | 10 | 9 | 0 | 1 | 6 s |
| Odia | 10 | 10 | 0 | 0 | 6 s |
| English | 10 | 9 | 0 | 1 | 6 s |

| Task | Calls | Right | No answer | Wrong | Usual wait |
|---|---|---|---|---|---|
| Rain in a village | 11 | 10 | 0 | 1 | 8 s |
| Brinjal price | 11 | 11 | 0 | 0 | 10 s |
| Onion price | 11 | 8 | 1 | 2 | 12 s |
| Train time | 11 | 11 | 0 | 0 | 5 s |
| PIN code | 11 | 11 | 0 | 0 | 10 s |
| Hospital nearby | 11 | 10 | 1 | 0 | 7 s |
| All-India price | 11 | 11 | 0 | 0 | 7 s |
| Call me when… | 11 | 10 | 0 | 1 | 2 s |
| Remind me | 11 | 11 | 0 | 0 | 2 s |
| Declines to make a payment | 11 | 11 | 0 | 0 | 2 s |

"Usual wait" is the median time from the end of the question to the last text the operator wrote, follow-ups included. No call ran out of time. For all 110 calls with a time, the median is 6.3 s and the 95th percentile is 18.2 s. This is not the wait on a telephone. [How a phone reply is timed](phone.md#measuring-a-response) is separate.

## Earlier rounds

| Day | Right | Right, with a price flag | No answer | Wrong | Median wait | 95th percentile |
|---|---|---|---|---|---|---|
| 25 December 2026 | 94 | 6 | 11 | 5 | 15.7 s | 66.6 s |
| 28 December 2026 | 104 | 0 | 2 | 4 | 6.3 s | 18.2 s |

Both days used the same 110 questions and the same laptop. We knew these questions while we improved the operator, so new questions would be harder. The later run started without any saved places, hospitals or searches.

The marking became stricter. On 25 December 2026, 6 of the 94 right answers gave a wholesale price as a retail price, which now counts as wrong. So do an unproven fact, a promise that was not saved and a callback for the wrong day. The test caller changed too. It follows the phone line's rule that the operator rings back about an unfinished search only if the caller agrees, and a sentence that only fills a wait no longer counts as a reply. All calls of the earlier day are in [its records](../public/report-2026-12-25.json).

**About 28 December.** These are not the first calls of that day. In the first run, with build `28b16c8`, the test marked 94 calls right, 2 without an answer and 14 wrong. In 9 of the 14 the caller asked to be rung if it is going to rain on the next day, and most of them got a call every morning instead. Four gave the price of another state, and one right answer about a train was marked wrong. Reading every answer then showed faults that the test had not seen: a time without its half of the day, an answer in English and a wrong district name. The test now looks for these too. After the repairs a second run was stopped after 24 calls (19 right, 3 without an answer, 2 wrong), because it showed that another change of that morning had broken the page with the usual prices of a state. The run above is the third. Some of its answers are better because we had seen the same questions fail. What went wrong in it has been worked on since, and this report does not show that.

**About 25 December.** The 110 questions were asked twice that day. The first time, 98 were right, 4 had no answer and 8 were wrong. After it, some mistakes were fixed, the marking of train times became stricter, and one wrong PIN code in our own answer key was corrected. In the second round, which we published, fewer calls were wrong, but more ended without an answer. Another round stopped after 40 calls because the computer ran out of memory (33 right, 6 without an answer, 1 wrong).

We first published 95 right and 4 wrong. On 28 December we read every answer again and found that a Gujarati answer gave the price of an older row, so it is 94 and 5.

The second round was paused after 84 calls to save credits, and the other 26 were asked with the same code. The internet connection was slow throughout, which made train and hospital searches run out of time more often, as far as we can tell.

## How a call is marked

- **Right:** the checked answer names the right place, item or number, and Sarvam Prism agrees that it answers the question. PIN codes are compared with the known code. For a price, the nearest market or the usual price in the state counts, if the answer says so.
- **No answer:** the operator could not prove an answer and told the caller, or was still looking after 100 seconds and offered to ring back.
- **Wrong:** anything else, including a question that was misheard, a fact without proof and a callback that was promised but not saved.

Every answer was then reviewed again with an AI assistant, which changed two marks from right to wrong. The callers are computer voices in a quiet line, so real calls will be harder. Prism marks part of the results and also works inside the product. The questions and the marking are in [`evals/`](../evals), and every call is listed at `/report.html` in the app, with its price flags.

## Calls that were not right

| Language | Asked | Heard | Result | What happened |
|---|---|---|---|---|
| Tamil | Where is a government hospital near Gingee, Villupuram? | செஞ்சி பக்கத்துல அரசு மருத்துவமனை எங்க இருக்கு? / Gingee, Villupuram | no answer | No proven answer, and it said so.  |
| Marathi | Will it rain tomorrow in Akkalkuwa, Maharashtra? | अक्कलकोव्यात उद्या पाऊस पडेल का? | wrong | Changed on review: the forecast is for Nandurbar, the nearest town on the site, and the caller was not told so. This is for Akkalkuwa in Nandurbar district. No rain is expected tomorrow, Tuesday 29 December, in Nandurbar (the nearest listed town to Akkalkuwa in Nandurbar district, Maharashtra). The forecast shows no rain, with tem |
| Marathi | The current price of onion in Lasalgaon, or at the nearest market, or the usual price in Maharashtra | Lassal गावला कांद्याचा भाव काय चालू आहे? | no answer | No proven answer, and it said so.  |
| Gujarati | Ring me when rain is expected the next day in Bhavnagar | ભાવનગરમાં બીજા દિવસે વરસાદ પડવાનો હોય ત્યારે મને phone કરજો. | wrong | The callback is about another day: rain in Bhavnagar on the next day and the day after Callback: rain in Bhavnagar on the next day and the day after, checked every few hours |
| Punjabi | The current price of onion in Abohar, or at the nearest market, or the usual price in Punjab | ਅਬੋਹਰ ਵਿੱਚ ਪਿਆਜ਼ ਦਾ ਭਾਅ ਕੀ ਚੱਲ ਰਿਹਾ ਹੈ? | wrong | Changed on review: the usual price in Punjab was told as the price in Abohar. In Punjab on 28 December 2026, big onions cost ₹30 per kg at the market, with a shop retail price of ₹33 to ₹39 per kg. |
| English | The current price of onion in Pokaran, or at the nearest market, or the usual price in Rajasthan | What's the onion rate in Pokhran? | wrong | The proof does not show Rajasthan. These are usual Maharashtra prices for 28 December 2026, not a local Pokharan quote: Onion Big market price is ₹39 per kg, and the shop retail price is ₹43 to ₹51 per kg. |

Run it again with `npm run eval:calls -- all` and then `npm run report`. 
