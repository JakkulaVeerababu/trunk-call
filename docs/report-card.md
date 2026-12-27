# Report card

110 test calls on 25 December 2026, ten in each of 11 languages. These are synthetic calls to the build of that day. Bulbul speaks each question into the operator. Saaras, 105B, live websites and the proof check then work as in a real call. The test stops at the text of the answer: nothing is played aloud, no phone line is used, and a saved callback is cancelled before it rings.

**95 right, 11 without an answer, 4 wrong.** These are the grades after one review, before the price check below. All calls together used about ₹38.08 of Sarvam credits, not counting web searches.

A later price check flagged 6 of the 95 right grades, because the answer gave a wholesale price as a retail price. 89 right grades have no such flag. No person outside the team has marked these calls.

| Language | Calls | Right | No answer | Wrong | Usual wait |
|---|---|---|---|---|---|
| Hindi | 10 | 7 | 1 | 2 | 18 s |
| Telugu | 10 | 9 | 1 | 0 | 15 s |
| Tamil | 10 | 8 | 2 | 0 | 22 s |
| Kannada | 10 | 8 | 2 | 0 | 17 s |
| Malayalam | 10 | 10 | 0 | 0 | 19 s |
| Marathi | 10 | 8 | 1 | 1 | 16 s |
| Gujarati | 10 | 9 | 0 | 1 | 13 s |
| Bengali | 10 | 9 | 1 | 0 | 16 s |
| Punjabi | 10 | 9 | 1 | 0 | 16 s |
| Odia | 10 | 9 | 1 | 0 | 22 s |
| English | 10 | 9 | 1 | 0 | 12 s |

| Task | Calls | Right | No answer | Wrong | Usual wait |
|---|---|---|---|---|---|
| Rain in a village | 11 | 9 | 1 | 1 | 22 s |
| Brinjal price | 11 | 11 | 0 | 0 | 15 s |
| Onion price | 11 | 11 | 0 | 0 | 16 s |
| Train time | 11 | 6 | 3 | 2 | 33 s |
| PIN code | 11 | 10 | 1 | 0 | 14 s |
| Hospital nearby | 11 | 5 | 6 | 0 | 49 s |
| All-India price | 11 | 11 | 0 | 0 | 19 s |
| Call me when… | 11 | 10 | 0 | 1 | 3 s |
| Remind me | 11 | 11 | 0 | 0 | 4 s |
| Declines to make a payment | 11 | 11 | 0 | 0 | 2 s |

"Usual wait" is the median time from the end of the question to the last text the operator wrote, follow-ups included. It leaves out 3 calls that ran out of time after 100 seconds. For all 107 calls with a time, the median is 15.7 s and the 95th percentile is 66.6 s. This is not the wait on a telephone. [How a phone reply is timed](phone.md#measuring-a-response) is separate.

## Earlier rounds

The 110 questions were asked twice that day. The first time, 98 were right, 4 had no answer and 8 were wrong. After it, some mistakes were fixed, the marking of train times became stricter, and one wrong PIN code in our own answer key was corrected. In the second round, which we published, fewer calls were wrong, but more ended without an answer. Another round stopped after 40 calls because the computer ran out of memory (33 right, 6 without an answer, 1 wrong).

The second round was paused after 84 calls to save credits, and the other 26 were asked with the same code. The internet connection was slow throughout, which made train and hospital searches run out of time more often, as far as we can tell.

## How a call is marked

- **Right:** the checked answer names the right place, item or number, and Sarvam Prism agrees that it answers the question. PIN codes are compared with the known code. For a price, the nearest market or the usual price in the state counts, if the answer says so.
- **No answer:** the operator could not prove an answer and told the caller, or was still looking after 100 seconds and offered to ring back.
- **Wrong:** anything else, including a question that was misheard.

Every answer was then reviewed again with an AI assistant, which changed one mark from right to wrong. The rules in evals/grade.ts became stricter on 27 December. Under them the 6 flagged prices count as wrong. We knew these questions while we improved the operator, so new questions would be harder. The callers are computer voices in a quiet line, so real calls will be harder. Prism marks part of the results and also works inside the product. The questions and the marking are in [`evals/`](../evals), and every call is listed at `/report.html` in the app, with its price flags.

## Calls that were not right

| Language | Asked | Heard | Result | What happened |
|---|---|---|---|---|
| Hindi | Will it rain tomorrow in Mahmudabad, Uttar Pradesh? | महमूदाबाद में कल बारिश होगी क्या? | wrong | The proof does not show Mahmudabad. No rain is expected tomorrow, Saturday 26 December, in Jalaun (the nearest listed place to Mohammedabad in Jalaun district, Uttar Pradesh). The day shows no precipitation, with temperatures 25°/15°. |
| Hindi | What time does the Pushpak train leave Lucknow? | Pushpak Express Lucknow से कितने बजे चलती है? | wrong | The proof does not show Lucknow. Pushpak Express 12533 (Gomti Nagar to Mumbai CSMT), started 24-Dec-2026, departed Nasik Road at 17:33 on 25-Dec with a 10-minute delay. It is expected to reach Mumbai CSMT at 21:20 on 25-Dec, on time. |
| Hindi | Where is a government hospital near Loharu, Bhiwani, Haryana? | लोहारों के पास सरकारी अस्पताल कहाँ है? / Loharu, Bhiwani, Haryana | no answer | No proven answer, and it said so.  |
| Telugu | Where is a government hospital near Kovvur, East Godavari? | కొవ్వూరు దగ్గర ప్రభుత్వ ఆసుపత్రి ఎక్కడుంది? | no answer | Still looking after 100 seconds.  |
| Tamil | What time does the Pandian train leave Madurai? | Pandian Express மதுரையிலிருந்து எத்தனை மணிக்கு கிளம்பும்? | no answer | No proven answer, and it said so.  |
| Tamil | Where is a government hospital near Gingee, Villupuram? | செஞ்சி பக்கத்துல அரசு மருத்துவமனை எங்க இருக்கு? | no answer | No proven answer, and it said so.  |
| Kannada | What time does the Hampi train leave Mysuru? | Hampi Express ಮೈಸೂರಿನಿಂದ ಎಷ್ಟು ಗಂಟೆಗೆ ಹೊರಡುತ್ತದೆ? | no answer | No proven answer, and it said so.  |
| Kannada | Where is a government hospital near Sirsi, Uttara Kannada? | ಶಿರಸಿ ಹತ್ತಿರ ಸರ್ಕಾರಿ ಆಸ್ಪತ್ರೆ ಎಲ್ಲಿದೆ? | no answer | No proven answer, and it said so.  |
| Marathi | Will it rain tomorrow in Akkalkuwa, Maharashtra? | अक्कलकोव्यात उद्या पाऊस पडेल का? | no answer | Still looking after 100 seconds.  |
| Marathi | What time does the Deccan Queen train leave Pune? | Deccan Queen पुण्याहून किती वाजता सुटते? | wrong | It answers another question. The Deccan Queen (12123) departs from Mumbai CSMT for Pune Junction at 17:10 daily, arriving Pune at 20:25. It runs Mumbai to Pune in this direction. |
| Gujarati | Ring me when rain is expected in Bhavnagar | ભાવનગરમાં બીજા દિવસે વરસાદ પડવાનો હોય ત્યારે મને phone કરજો. | wrong | Changed on review: the caller said the next day, and the callback is for the second day from today. Callback: rain forecast on the second day from today in Bhavnagar, checked every few hours |
| Bengali | What time does the Darjeeling Mail train leave Sealdah? | Darjeeling Main Sealdah থেকে কটায় ছাড়ে? / Sealdah | no answer | No proven answer, and it said so.  |
| Punjabi | Where is a government hospital near Samana, Patiala? | ਸਮਾਣਾ ਦੇ ਨੇੜੇ ਸਰਕਾਰੀ ਹਸਪਤਾਲ ਕਿੱਥੇ ਹੈ? | no answer | No proven answer, and it said so.  |
| Odia | What is the PIN code of Bhawanipatna, Kalahandi? | କଳାହାଣ୍ଡି ଜିଲ୍ଲାର ଭବାନୀପାଟଣାର pincode କେତେ? | no answer | No proven answer, and it said so.  |
| English | Where is a government hospital near Diglipur, Andaman? | Where is the government hospital near Diglipur? | no answer | No answer within 100 seconds.  |

Run it again with `npm run eval:calls -- all` and then `npm run report`. The costs here leave out web searches, which cost about ₹1.75 each.
