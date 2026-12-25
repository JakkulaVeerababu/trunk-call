# Trunk Call

**The whole internet, one phone call away.** You call, say what you need in your own language, and an AI operator uses real websites for you while you stay on the line.

Built for the Sarvam Year-End Hackathon 2026, Stop Procrastinating track: *an agent that gets everyday tasks done for you.*

## Why

People put off small online jobs because the websites are hard: English menus, tiny forms, slow portals. More than 200 million people in India use a feature phone and cannot open those websites at all. Everyone knows how to make a phone call.

## What it does

1. You ask, in any of 11 languages: "Will it rain tomorrow in Kalikiri village?"
2. The operator opens a real website and works through it: menus, dropdowns, forms.
3. If the site needs something you did not say, it asks you.
4. It tells you the answer in your language, and shows the exact words on the page that prove it.

The web page shows the call, a live view of the website, and a printed record of every step with its running cost in Sarvam credits.

## Proof or silence

A wrong price told confidently is worse than no price. An answer is spoken only if all of these hold ([`src/operator/proof.ts`](src/operator/proof.ts)):

- every quote behind it (the row, its heading, the date) is on the page, word for word;
- every number in the answer is on that page, or was said by the caller;
- the quotes are the site's own information, not text planted to trick an AI;
- Sarvam Prism agrees that the quotes support the answer.

Then the spoken sentence itself is checked against the proven answer ([`src/operator/spoken.ts`](src/operator/spoken.ts)), because facts can slip while they are put into another language. In testing, this step caught a price given per *maund* instead of per *quintal*, and an older price called "today's". `npm run eval:spoken` runs it on 22 labelled right and wrong sentences in 9 languages.

## Every village, not just big cities

People call from everywhere, so the operator starts from sources that cover small places:

| Need | Source | Covers |
|---|---|---|
| Crop and vegetable prices | Mandi Bhav India, VFPCK Kerala, Department of Consumer Affairs | 3,000+ mandis (the site's own figure), 19 markets, all-India averages |
| Weather | Yr, India Meteorological Department | Villages, towns and cities |
| PIN codes and post offices | Postal PIN Code | Post offices across India |
| Village facts | VillageInfo | 6.6 lakh villages (the site's own figure) |
| Hospitals, banks, bus stands nearby | OpenStreetMap | Any mapped place |
| Trains | etrain.info, Indian Railways | Trains and stations |

Village names reach a phone operator by ear, and models like to "correct" them into other places. So the operator looks the name up in India's post office list under several spellings first ([`src/operator/placenames.ts`](src/operator/placenames.ts)): "Angal" becomes Angallu, "Kazhugumalai" becomes Kalugumalai. If several places share a name, it asks which district.

`npm run eval:places` looks for one place, mostly small, in each of the 36 states and union territories. On 25 December 2026 it found 33 in the post office list and 32 on the weather site, and each of the 36 in at least one of them.

## Safety

Every action passes a gate before it happens ([`src/operator/gate.ts`](src/operator/gate.ts)):

- **Fixed rules first.** Passwords, one-time codes, CAPTCHAs, bank details and identity numbers are never filled in. No model can overrule this.
- **Then Sarvam Prism** scores whether a click would change something in the real world or share personal details. If so, the operator asks you, and only a clear yes counts.
- **Doubt means ask.** If Prism cannot be reached, anything that is not a plain lookup needs your permission.
- **The open web, carefully.** The operator can open any secure public website ([`src/operator/web.ts`](src/operator/web.ts)). It can never reach private networks, it leaves adult, gambling and scam sites, and it respects sites that refuse automated visitors. The caller is told when an answer is not from a government website.

## Sarvam products in use

| Product | Where | Job |
|---|---|---|
| Sarvam 105B | [`src/call.ts`](src/call.ts) | Runs the conversation and decides what to look up |
| Token Factory (GLM 5.3 Flash, with Gemma 4 when it is busy) | [`src/operator/navigator.ts`](src/operator/navigator.ts) | Sees the page and picks each step |
| Sarvam Prism | [`src/operator/gate.ts`](src/operator/gate.ts), [`proof.ts`](src/operator/proof.ts), [`spoken.ts`](src/operator/spoken.ts) | Scores risky clicks, checks answers and the spoken words, judges a spoken yes |
| Saaras v4 | [`src/sarvam/speech.ts`](src/sarvam/speech.ts) | Hears the caller live, mixed languages included |
| Bulbul v4 Flash | [`src/sarvam/speech.ts`](src/sarvam/speech.ts) | The operator's voice, one per language |
| Dictate | [`src/sarvam/dictate.ts`](src/sarvam/dictate.ts) | Turns a rambling spoken answer into one clean form value |
| Mayura | [`src/sarvam/text.ts`](src/sarvam/text.ts) | Everyday translation, and names in English letters for forms |

**Languages:** Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and English.

## Run it

You need [Node.js 24 or newer](https://nodejs.org) and a [Sarvam API key](https://indus.sarvam.ai/key-management).

```bash
git clone https://github.com/JakkulaVeerababu/trunk-call.git
cd trunk-call
npm install
npm run setup          # downloads the browser the operator uses
cp .env.example .env   # then add your SARVAM_API_KEY
npm start
```

Open http://localhost:8787, press a language key, then press **Call**. Press **#** to type instead of speaking.

Already have Chrome? Set `BROWSER_PATH` in `.env` to its program file and skip `npm run setup`.

```bash
npm test        # tests, using a practice website and a stand-in for Sarvam
npm run check   # type check

# These use your Sarvam credits, a few rupees at most
node --env-file=.env scripts/check-sarvam.ts                      # one small request to each product
node --env-file=.env scripts/try-call.ts en "What is the price of tomatoes today?"
```

## How it fits together

```
 microphone ──► Saaras ──► Sarvam 105B ──► "look this up"
                              ▲                  │
 speaker ◄── Bulbul ◄─────────┤                  ▼
                              │        ┌── see the page (GLM 5.3 Flash)
                    answer + proof ◄───┤── check the step (Prism)
                                       └── act in a real browser (Playwright)
```

## Status

Early build, first day of the hackathon. Spoken calls work end to end on live websites. Checked so far:

| Asked in | Question | Website |
|---|---|---|
| Telugu | Rain tomorrow in Angallu village | Yr |
| Tamil | PIN code of Kalugumalai | Postal PIN Code |
| Hindi | Garlic price in Neemuch mandi | Mandi Bhav India |
| Gujarati | Onion price in Gondal yard | Mandi Bhav India |
| Kannada | Government hospital near Mulbagal | OpenStreetMap |
| Bengali | PIN code of Karimpur, Nadia | Postal PIN Code |
| Marathi | PIN code of Karimpur, after asking which district | Postal PIN Code |
| Punjabi | Rain tomorrow in Zira | Yr |
| Odia | Rain tomorrow in Bhawanipatna | Yr |
| Malayalam | Tomato price in Palakkad market | VFPCK, Kerala |
| English | When the Charminar Express leaves Hyderabad | etrain.info |

Most of these were typed. Telugu and English calls have also been answered from speech. An answer usually takes 10 to 75 seconds, mostly spent waiting for websites, and costs under ₹2 in Sarvam credits.

Known gaps: questions outside the sources above are slower and can fail, because search engines refuse automated visitors and the operator has to know the address. Jan Aushadhi lookups are untested. The greetings and wording have not been checked by native speakers.

Next: a real phone number with Sarvam Voice Agents, reading PDF notices with Document AI, callbacks for slow jobs, and success rates measured per language.

Government websites go down often. When one does, the operator tries another, and says so if it cannot get an answer.
