# From an offer to a decision

Start with **Compare mandis** on the [live keypad](https://13-234-200-110.sslip.io/keypad.html), or tell the operator the load, crop, markets, districts, states, freight and commission. Ask for a fresh comparison. Live lookups and voice calls can consume credits. The [sample](https://13-234-200-110.sslip.io/#decision) uses fixed quotes and never places a call.

## The sample trip, step by step

> “Will I earn at least ₹500 more if I take my tomatoes to Chittoor? Call me either way before 10 AM. I need to book the truck.”

A buyer collects 500 kg of tomatoes at ₹29/kg, so the farmer earns **₹14,500** without travelling. The market pays ₹34/kg, minus the truck and a 2% commission.

| Sale of 500 kg | Truck for ₹1,400 | Truck for ₹2,200 |
| --- | ---: | ---: |
| Gross sale | ₹17,000 | ₹17,000 |
| Commission | ₹340 | ₹340 |
| Truck | ₹1,400 | ₹2,200 |
| **Take-home amount** | **₹15,260** | **₹14,460** |
| Compared with the buyer | ₹760 more | ₹40 less |

The farmer can pay **up to ₹1,660 for the truck** and still take home ₹500 more. Try it in the [30-second demo](https://13-234-200-110.sslip.io/#decision), which uses sample prices, a fast clock and [saved Bulbul speech](../public/decision.js):

- **Keep the ₹500 target.** The page rings at 8:30 AM of the sample day, because the market is ₹760 ahead.
- **Raise the target to ₹800.** At the final check, 9:45 AM, the operator reports a ₹40 shortfall.
- **Select “Try a day with no verified prices”.** It says which evidence is missing, and gives no estimate.

Both estimates assume that the whole load sells at the quoted price. In a live call, add “call me either way” before you confirm. The operator then makes a final check 15 minutes before the deadline. [See the monitoring rules](pilot.md#try-a-fresh-comparison).

## Decide whether to travel

Confirm a pickup bid such as “Compare pickup at ₹29 per kg with ₹0 deductions.” After the read-back, try each question individually.

| Request | Operator response |
| --- | --- |
| “How much can I pay the truck driver?” | The break-even fare and the ceiling for the requested advantage. |
| “What should I ask the buyer?” | The minimum pickup bid per kg to match the current trip. |
| “What if 5% of my tomatoes spoil?” | A revised estimate with rounded quantities, commission and freight. |
| “కిరాయి ౧౪౦౦ అయితే?” | Change the fare to ₹1,400 and retain the other assumptions. |
| “अगर सिर्फ ३०० किलो हो तो?” | Reduce the load to 300 kg and compare again. |
| “Plan B” | Compare the selected trip with a different market if pickup is unavailable. |
| “Reset estimate” | Discard the hypothetical changes. |

The same questions can follow a callback when it carries a fresh comparison and confirmed pickup offer. A stale or unavailable quote requires a new comparison. The operator cannot commit a sale, place an order, approve a loan or book a vehicle. Actual prices may change before delivery.

## Get a combined update

Ask within five minutes of a successful comparison. “Farm plan now with weather” combines the current market estimates with a forecast at the **first listed market**. Add “and trucks” and the six digits of the relevant **public bulletin** to include the number of open notices. A listing is neither a seat reservation nor a guarantee that the route fits. A missing source is called out separately.

For a fresh check tomorrow, choose **Farm plan now or tomorrow** under the comparison and review the draft. Alternatively, say one of the following.

- “Morning brief tomorrow at 8 AM with weather”
- “రేపు ఉదయం నివేదిక 8 గంటలకు వాతావరణం”
- “कल सुबह की रिपोर्ट 8 बजे मौसम”

Choose a time from 7 AM to 11:59 AM in India. One morning is the default. For a short series, choose **Repeat for three mornings** or say “Morning brief tomorrow at eight AM with weather for three mornings”. The operator reads back the duration, time, market and delivery channel before asking for confirmation. Spoken times also work in Telugu and Hindi.

- “రేపు ఉదయం ఎనిమిది గంటలకు మార్కెట్ వివరాలు చెప్పండి మూడు రోజులు”
- “कल सुबह साढ़े आठ बजे मंडी की रिपोर्ट बताओ तीन दिन तक”

The operator checks the same load and grade each morning using your original trip costs. Each check has a five-minute delivery window. A missed day is skipped. The series ends after the third morning, with at most one ring per morning and no catch-up calls. The browser tab must stay open for web callbacks. Keep the phone line available for phone callbacks. Say **“Cancel my morning brief”** on the same line or cancel the pending item in **Tasks** to stop all remaining checks.

### Call only when the trip meets two conditions

After confirming a pickup price and deductions, choose the conditions in the morning form or say one of these requests. The amounts below are examples for a load already compared at Chittoor.

- “Call me tomorrow morning at eight if Chittoor beats pickup by at least ₹270 and rain is at most 1.8 mm.”
- “రేపు ఉదయం ఎనిమిది గంటలకు పికప్ కంటే చిత్తూరులో కనీసం ₹270 ఎక్కువ వస్తే వర్షం 1.8 mm మించకపోతే కాల్ చేయండి.”
- “कल सुबह आठ बजे पिकअप से चित्तूर में कम से कम ₹270 ज्यादा मिले और बारिश 1.8 mm से अधिक न हो कॉल करें।”

The operator compares the **whole load's net proceeds** after stated costs against the confirmed pickup offer. It checks the day's rainfall forecast at the **named market** using Yr. Both thresholds include equality. The buyer's offer is an assumption you supplied and should be reconfirmed before selling.

| Morning check | Default | With “call me either way” |
| --- | --- | --- |
| Both conditions verified and met | Ring once | Ring once |
| Gain too low or forecast too wet | Stay silent | Explain the shortfall |
| Price, grade or rain amount unavailable | Stay silent | Identify what could be checked |

For updates even on a shortfall, append “call me either way” to the request. To schedule three mornings, add “for three mornings” at the end. Review the read-back and confirm explicitly. An unavailable precipitation amount is never treated as zero. A call can still be skipped when the budget is exhausted, the line is busy for the full window or the service is offline. Each morning has a separate delivery ID so a late carrier report cannot acknowledge a later call.

## Answer by key

On a live browser call the confirmation controls appear only for an eligible market read-back. Select **1** to accept, **2** to decline or **3** to display the question again. The question expires after 45 seconds. Typed numbers remain ordinary text.

A phone gateway that can forward DTMF events can use the authenticated `/phone/turn` integration. Retain `keypad_id` from the response containing the question. Send a single string digit in `dtmf` with the same `interaction_id`, verified `caller` and `keypad_id`, omitting `words`. The gateway must never speak the handle. Digit 3 repeats the pending question. The first valid 1 or 2 consumes the handle. Private task codes, desk sessions and general website actions are excluded. Speech remains available. Physical digit delivery through the deployed Sarvam agent has not been verified.

## Technical checks

```sh
node --test test/briefing.test.ts test/negotiation.test.ts test/offer.test.ts test/cooperative-calls.test.ts test/phone.test.ts test/desk-review.test.ts
```

The fixtures replace the network and dialer. They exercise the application contract without measuring carrier behaviour, field adoption or real-world market accuracy.
