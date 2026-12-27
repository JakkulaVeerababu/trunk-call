# Negotiating a crop sale by voice

Trunk Call lets a farmer compare taking a load to a mandi with selling it to a buyer who collects it. The farmer can rehearse a question for the buyer or driver, compare another fare and check what happens if one arrangement falls through.

The operator does not contact either party, book transport or sell anything. A separate, confirmed request is required to schedule an alert.

## Try it without a call

Open the [pickup worksheet](https://13-234-200-110.sslip.io/tour.html#pickup). Review the sample buyer's terms and tick the box if they match. Expand **Practise a conversation or try Plan B** and select a situation. The line changes with the load, deductions and market costs.

**Hear this line** uses a local voice on the device when one exists for the selected language. Otherwise the text remains available to read or copy. This exercise uses sample prices and makes no Sarvam requests.

## Ask during a call

First compare two or more markets for the same load. Provide the price per kilogram for farm pickup and the total deductions, even when the buyer takes nothing off. Confirm the readback. A fresh pickup alert also supports these questions on the return call. On a shared phone, use the original task code to replay a private result.

| What to say | What the operator does |
| --- | --- |
| “What should I say to the buyer?” | Gives a short line with the load, crop, grade, price per kg, total deductions and a question about payment. |
| “How much can I pay the truck driver?” | Gives the break-even trip cost and, when set, the maximum fare that preserves the requested gain. |
| “What should I say to the driver?” | Suggests an all-in price no higher than the stated fare or the calculated ceiling. If even a free ride misses the target, it says so. |
| “Plan B” | Ranks pickup and the two highest net market estimates, including ties. |
| “What if the buyer backs out?” | Compares the remaining trips. Warns if none leaves a positive amount. |
| “The truck cancelled” | Leaves out travel. Asks the farmer to confirm collection with the buyer. |
| “What if they cancel?” | Asks whether the farmer means the buyer, the truck or both. A short answer selects the scenario. |
| “Repeat the numbers slowly” | Separates the load, fare, market net, pickup net and difference into short labelled phrases. |
| “Reset estimate” | Clears the hypothetical changes and returns to the original comparison. |

Cancellation scenarios apply to that answer only. They never cancel an alert or change an agreement. A failed buyer and a failed truck together leave no confirmed option.

### Correct one figure at a time

| English | తెలుగు | हिन्दी |
| --- | --- | --- |
| “Actually, fare 2200, not 1400.” | “లారీ కిరాయి ౧౪౦౦ కాదు ౨౨౦౦.” | “किराया १४०० नहीं २२०० कर दो।” |
| “What if I sell only 300 kg?” | “కాదు, లోడ్ ౩౦౦ kg మాత్రమే.” | “नहीं, load को ३०० kg कर दो।” |
| “What should I say to the buyer?” | “వ్యాపారికి ఏం చెప్పాలి?” | “खरीदार से क्या कहूँ?” |
| “What should I say to the driver?” | “డ్రైవర్ కి ఏం చెప్పాలి?” | “ड्राइवर से क्या कहूँ?” |
| “Just the numbers.” | “లెక్క నెమ్మదిగా చెప్పు.” | “हिसाब धीरे बोलो।” |

A corrected fare persists for the next hypothetical question in that conversation. If an old amount is supplied, it must match the current estimate. For example, after changing the fare to ₹2,200, saying “Fare 1500, not 2100” leaves the calculation unchanged. Corrections never edit a confirmed alert.

## An example with a changed fare

Suppose the comparison is for 500 kg and the buyer offers ₹29 per kg with no deductions. Pickup leaves ₹14,500. At ₹34 per kg, 2% commission and ₹1,400 transport, Chittoor leaves ₹15,260. A second market at ₹28 per kg with ₹600 transport and no commission leaves ₹13,400.

- The fare can rise to ₹1,660 while preserving an extra ₹500 over pickup. The break-even fare is ₹2,160.
- At a ₹2,200 fare, Chittoor leaves ₹14,460. Pickup now leads by ₹40. The mathematical matching price is ₹28.92 per kg. The operator keeps the buyer's higher ₹29 offer as the minimum ask.
- If the buyer backs out at that point, Chittoor leads the other market by ₹1,060.
- At just 10 kg, both trips lose money. The operator warns about the loss and never suggests a zero-price sale.

## Calculation and evidence limits

The operator checks the original, same-grade price rows on every turn. It requires today's comparison in India, checked within the past five minutes. An expired or inconsistent comparison requires a fresh lookup. The worksheet is independent of live quotes.

The operator estimates net proceeds from the costs supplied. A quantity change applies to every route. Changes to fare, commission, spoilage or market price apply to the selected destination. Other destinations keep their own assumptions. Pickup terms cover the whole load. A suggested buyer price is at least the highest of the confirmed offer, the scenario offer and the rate needed to match the best available market. Confirm quality, actual charges and payment terms before making a sale.

The [calculation](../src/operator/negotiation.ts) works from rounded paise and grams. [Caller tests](../test/negotiation.test.ts) use local price fixtures and a simulated phone connection. [Worksheet tests](../test/farm-pickup.test.ts) run in a browser without a live service.
