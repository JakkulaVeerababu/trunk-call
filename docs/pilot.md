# Trunk Call field pilot

For people who try the crop-sale features with farmers and buyers at a mandi, a wholesale produce market. Start with the walkthrough. It needs no key.

[Try the pickup example](https://13-234-200-110.sslip.io/tour.html#pickup) · [Split a truck fare](https://13-234-200-110.sslip.io/cooperative.html) · [Review an application](https://13-234-200-110.sslip.io/schemes.html) · [Operator setup](cooperative.md)

## A three-minute walkthrough without a key

[Watch the 62-second walkthrough](media/pilot-walkthrough.mp4). It uses local screen captures, sample prices, a simulated monitoring window and synthesized English narration with captions.

1. Open **What if a buyer collects the crop at my farm?** in the [sample sale](https://13-234-200-110.sslip.io/tour.html#pickup). Review the entire 500 kg load, a ₹29/kg offer and zero deductions. Tick the confirmation. Pickup leaves ₹14,500. Chittoor leaves ₹14,770. At ₹29.54/kg the buyer matches the better estimate.
2. Open **Would a later market price be worth the trip?** Set a ₹500 difference and 10 am cutoff. Start the simulation. The initial ₹270 gap falls short. Try ₹3,400 per quintal in Chittoor before the deadline. The gap becomes ₹760. Move that quote to 10 am and the window has closed. No live task is created.
3. Record a hypothetical settlement after pickup. If the buyer accepted 499 kg at ₹30 and deducted ₹100, the reported net would be ₹14,870. The ₹370 difference measures estimation error. Demonstrating a saving would require knowing what the other route actually paid.
4. Open **Shared transport**. Divide a ₹2,000 fare between 500, 700 and 800 kg. Compare the three shares. With a [privately provisioned group](cooperative.md), members can join a proposed route and approve their shares. Changing the load cancels old approvals. A coordinator must arrange the actual vehicle.

## Try a fresh comparison

A hosted live call uses credits. In the market calculator, select **Try two Annamayya markets**, review the routes and costs, and open the draft on the keypad. Start a call and send the draft. The keyboard and phone operator use the same calculation.

A caller can ask in stages. The following wording is also accepted directly in the English text keypad.

> Compare net proceeds for 500 kg of Tomato at Madanapalle, Annamayya, Andhra Pradesh (₹600 per trip, 0% commission) and Mulakalacheruvu, Annamayya, Andhra Pradesh (₹1400 per trip, 2% commission). Use comparable mandi prices.

If several grades match across all destinations on the latest common day, listen to the numbered options. Say “two”, “రెండోది” or “दूसरा” for the second grade, or say “more” to hear the next group when offered. The operator keeps the original load and costs. Picking a grade only compares prices. It gives no permission to schedule a call.

A comparison can use a common quote date up to three days old. The operator gives the date and tells you how many markets match reviewed government records when available. An older snapshot cannot confirm a newer price. Conflicting prices for the same market, day, crop and grade block the ranking. For a pickup alert, wait for quotes from the current Indian day.

> Compare pickup at ₹29 per kg with ₹0 deductions.

Review the readback. Confirm only if the same buyer accepts the entire load at that price and all deductions are included. The price needed to match the best market is rounded up to the first paisa that covers the estimate. To monitor a change, make a separate request.

> Call me tomorrow before 10 AM if Madanapalle beats pickup by at least ₹500.

This requires separate confirmation. The scheduler checks from 7 am IST or the current time, whichever is later, every 30 minutes under normal conditions. The deadline must be today or tomorrow, after 7 am and no later than 9 pm. For an alert, the market quotes must match the day and grade. The local offer is a caller-supplied assumption. Confirm it again with the buyer before travelling. A phone alert reserves one dial attempt. A browser alert requires an open tab. No qualifying verified quote means no alert.

**Optional final update.** Add “Call me either way.” to the request before confirming, or select that option in the [market worksheet](https://13-234-200-110.sslip.io/tour.html#pickup) to edit the draft. Telugu callers can add “లేకపోయినా చెప్పండి.” and Hindi callers “नहीं हुआ तो भी बताइए।” The operator reads back the final check time. This must be at or after 7 am IST and still in the future.

For a 10 am deadline, a qualifying price can trigger an early attempt. Otherwise the operator makes a fresh check at 9:45 am and tries to report the outcome before 10 am. A verified smaller gain produces a shortfall. An unavailable or mismatched quote produces an explicit unknown result. The operator never substitutes an earlier price for this final check. A busy line, missing consent, a paused task, a closed tab, exhausted funds or a missed call can prevent delivery. There is no second dial if the first attempt is missed.

The [30-second exercise](https://13-234-200-110.sslip.io/#decision) uses a separate sample timeline. It cannot create a real monitoring job.

## Voice shortcuts for a personal mobile

Say **“remember farm Kalikiri tomato 1400”**, **“నా పొలం కలికిరి టమాటా 1400”** or **“मेरा खेत कलिकिरी टमाटर 1400”**. The operator reads back the village, crop and whole-trip charge. To save, say **“save farm”**, **“పొలం సేవ్”** or **“खेत सहेजें”** on the next turn within a minute. Otherwise the draft expires.

- Keep the spoken six-digit profile code private. On the same mobile, use **“use farm”** followed by the code. The operator asks which journey the charge covers. The hints apply during this call only.
- Say **“forget farm”** followed by the code to erase a profile. End the call to clear conversation context. Cancel any existing alerts separately.
- This shortcut covers tomatoes, onions, potatoes and brinjal. Five profiles per phone are allowed. Profiles expire after 30 days. The operator limits repeated failed guesses and closes shared viewing before handling profile commands.
- The SQLite file stores village, crop and trip cost alongside keyed digests. The voice provider handles speech and may retain transcripts. A profile code is a convenience on a shared phone. Avoid saving private details if anyone else can hear or review your calls. Rotating the phone secret makes previous codes unusable.

## Review an official daily report

Use the [official daily variety report](https://www.data.gov.in/resource/variety-wise-daily-market-prices-data-commodity) for the needed state and district or an authorized [data.gov.in key](https://data.gov.in/apis/9ef84268-d588-465a-a308-a864a43d0070). The Windows helper `deploy/market-review.ps1` accepts `-Mode File` for CSV or JSON and `-Mode Key` for a one-time masked prompt. Use `-PreviewOnly` to stop after local validation. For deployment, pass `-Server ubuntu@HOST -KeyPath PATH_TO_KEY` and verify the normalized report against the original before typing **INSTALL**. Only the rows travel to the application servers. The prompt never stores the government key. Confirm both installations succeed.

The CSV must carry state, district, market, commodity, variety, grade, arrival date, minimum, maximum and modal prices in rupees per quintal. Preserve the original column names, day-first dates and units. A missing grade, malformed record or an export whose latest date is over six days old fails review. A passing import covers only matching dates and grades in that snapshot. Refresh it before relying on newer quotes. Never supply example data to either live installation.

## Independent price checks

The main comparison uses public mandi pages. An operator can stage the [AGMARKNET daily mandi resource](https://data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi) or import a reviewed AGMARKNET or eNAM export. Verify the original publication, including its URL, district, date, unit, variety and grade, before installing it. The importer checks structure and allowed hosts. It cannot authenticate a file supplied by an operator. A buyer's offer is never an official market observation.

Use a JSON array in the following shape. This row illustrates the format with fictional values. It must not be loaded as live evidence.

```json
[{
  "source": "eNAM",
  "url": "https://enam.gov.in/",
  "market": "Example Yard",
  "district": "Example District",
  "state": "Example State",
  "crop": "Tomato",
  "grade": "Local FAQ",
  "date": "2025-01-01",
  "modalRupeesPerQuintal": 1000
}]
```

Run `npm run import:prices -- /path/to/reviewed.json` as the service user in each installation. An accepted file replaces the previous snapshot. A matching independent record appears with the source evidence. Conflicting modal prices block the ranking. An unmatched record adds no corroboration. Interactive visits can reuse the same public price table for less than one minute within the Indian day. Scheduled grade-specific checks fetch the source again.

### Stage a government export

For the [Open Government Data API](https://data.gov.in/apis/9ef84268-d588-465a-a308-a864a43d0070), make the operator’s key available only to the import process as `DATA_GOV_IN_API_KEY`. Never paste a key into a command or set it in browser code. This optional command requests only the fixed mandi resource. It stages a private file for inspection and leaves the active snapshot unchanged. Normal calls do not access this API.

```sh
npm run import:prices -- --stage-agmarknet /private/mandi-review.json
# After checking the staged export against the original publication
npm run import:prices -- /private/mandi-review.json
```

If you already reviewed a complete API response or an array of official rows, install it with `npm run import:prices -- --agmarknet-json /private/reviewed-rows.json`. Supply the state, district, market, commodity, variety, grade, arrival date in DD/MM/YYYY and minimum, maximum and modal prices in rupees per quintal. The converter joins variety and grade for matching. It rejects incomplete pages, missing grades, future dates, conflicting units and invalid price ranges. Both import modes accept up to 25,000 rows and 10 MB. For larger or incompatible feeds, use a smaller reviewed export.

The check uses the same crop, market, district, state, grade and market day. Repeating the same row never adds another source. A conflicting comparable modal value blocks the estimate, reuse, target alert and morning ranking. No matching row means only the original market source supports that quote. The government and third-party sites may draw from the same underlying report. The check demonstrates agreement across publications.

### Schedule a report for review

The web server can stage AGMARKNET reports at 06:30 and 14:30 IST, with up to two minutes of variation. Install [the service](../deploy/trunk-market.service) and [timer](../deploy/trunk-market.timer) in `/etc/systemd/system/`, run `systemctl daemon-reload` and enable `systemctl enable --now trunk-market.timer`. The service skips the request while `/etc/trunk-call-market.env` is absent. An operator with an authorized key can place `DATA_GOV_IN_API_KEY` in that root-owned file with mode 0600. Keep it out of Git.

The job accepts only a consistent report whose newest observation is from today or yesterday in India. It writes `data/market-review/pending.json` under the web account. A failed refresh leaves the previous candidate intact. Make a private, timestamped copy before reviewing so the next run cannot change it. Compare it with the official source. Install that exact reviewed copy on each service using the import command above. The timer cannot publish prices or replace the live snapshot.

## Run and measure

| Check | Method |
| --- | --- |
| Offline pricing, deadlines, consent, units and cache behavior | `npm run eval:pilot` |
| Original language and task regression suite | `npm run eval:offline` |
| Private, aggregate operational report for today | `npm run operations` in each installation |
| Dated operations report | `npm run operations -- YYYY-MM-DD` |
| One short, synthetic Telugu speech round trip, billed by Sarvam | `node --env-file=.env scripts/check-pickup-speech.ts --live` |

The operations report uses retained queue events and local cost logs. Its cost per completion divides installation-wide spending by observed completions. It cannot assign an exact invoice amount to a particular farmer. No provider call or payment is triggered by the report.

For field trials, recruit willing participants through a coordinator. Record the attempts including refusals and missed calls. Track whether the person could explain the choice, whether the result arrived in time, and the absolute difference between estimated and reported net. Keep self-reported outcomes separate from those reviewed against receipts. [Field-test protocol](field-tests.md)
