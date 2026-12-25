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

It also does the jobs people put off:

- **"Call me when…"** Ask to be rung when onion goes above a price or rain is forecast. It keeps checking and rings you with the news. Hang up during a slow search and it rings back with the answer. ([`src/watch.ts`](src/watch.ts))
- **"Read my letter."** Show it a photo or PDF of a bill or notice. It tells you what it says, what to do and the last date, and offers to ring you the day before. ([`src/letter.ts`](src/letter.ts))
- **Forms.** It fills in a public form from what you say, asks for what is missing, reads it all back, and sends it only after a clear yes. Ask for the "practice complaint form" to try it safely.
- **Replays.** Save a call and share exactly what the operator saw and did. `npm run video -- <replay id> hi-IN,te-IN` turns it into a narrated video in several languages: [Hindi](docs/media/proof-hi.mp4), [Telugu](docs/media/proof-te.mp4), [English](docs/media/proof-en.mp4).
- **Any phone.** The same operator answers a real phone number through Sarvam Voice Agents. On 25 December 2026 it answered its first questions on a real call, in Telugu, about 15 to 21 seconds after each question reached the app. Ringing back missed calls is built but not yet tried on a real phone. [How to connect a number](docs/phone.md).

## Proof or silence

A wrong price told confidently is worse than no price. An answer is spoken only if all of these hold ([`src/operator/proof.ts`](src/operator/proof.ts)):

- every quote behind it (the row, its heading, the date) is on the page, word for word;
- every number in the answer is on that page, or was said by the caller;
- the quotes are the site's own information, not text planted to trick an AI;
- Sarvam Prism agrees that the quotes support the answer;
- a price is current: at most ten days old. If the village's own market has nothing that new, the operator uses the district, then the usual price in the state, and says which one it is.

Then the spoken sentence itself is checked against the proven answer ([`src/operator/spoken.ts`](src/operator/spoken.ts)), because facts can slip while they are put into another language. In testing, this step caught a price given per *maund* instead of per *quintal*, and an older price called "today's". `npm run eval:spoken` runs it on 27 labelled right and wrong sentences in 9 languages.

## Every village, not just big cities

People call from everywhere, so the operator starts from sources that cover small places:

| Need | Source | Covers |
|---|---|---|
| Crop and vegetable prices | Mandi Bhav India, Vegetable Market Price, VFPCK Kerala, Department of Consumer Affairs | 3,000+ mandis (the site's own figure), usual prices for each state, 19 markets, all-India averages |
| Weather | Yr, India Meteorological Department | Villages, towns and cities |
| PIN codes and post offices | Postal PIN Code | Post offices across India |
| Village facts | VillageInfo | 6.6 lakh villages (the site's own figure) |
| Hospitals, banks, bus stands nearby | OpenStreetMap | Any mapped place |
| Trains | etrain.info, Indian Railways | Trains and stations |
| Anything else | Web search by a Sarvam managed agent | Any public website, which still has to prove the answer |

Village names reach a phone operator by ear, and models like to "correct" them into other places. So names are first written in English letters by plain code, in any Indian script ([`src/operator/letters.ts`](src/operator/letters.ts)): దొమ్మేరు is "dommeru" and never "Dodameru". Then the operator looks the name up in India's post office list under several spellings first ([`src/operator/placenames.ts`](src/operator/placenames.ts)): "Angal" becomes Angallu, "Kazhugumalai" becomes Kalugumalai. If several places share a name, it asks which district.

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
| Mayura | [`src/sarvam/text.ts`](src/sarvam/text.ts) | Everyday translation |
| Document AI | [`src/sarvam/document.ts`](src/sarvam/document.ts) | Reads the photo or PDF of a letter |
| Managed Agents | [`src/sarvam/scout.ts`](src/sarvam/scout.ts) | Searches the web for pages the operator then opens itself |
| Content Studio | [`src/sarvam/dubbing.ts`](src/sarvam/dubbing.ts) | Dubs a proof video into other languages |
| Voice Agents | [`src/phone.ts`](src/phone.ts) | Answers a real phone number; placing calls is built but not yet tried |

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
npm test        # tests, using practice websites and a stand-in for Sarvam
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

## Report card

<!-- numbers -->
110 spoken test calls on 25 December 2026, ten in each of 11 languages: **95 right, 11 without an answer, 4 wrong.** The usual wait was 16 seconds, and all of them together used ₹38.08 of Sarvam credits, not counting web searches.

Every call, right or wrong, is in the [report card](docs/report-card.md) and at `/report.html` in the app.

## Known gaps

- The test callers are computer voices on a quiet line. Real voices, bad lines and strong accents will be harder.
- The phone line runs from a laptop for now, so it answers only while that is on. The number is not published here, because every call uses credits.
- Callbacks ring an open page. Ringing a phone is not set up yet, so a closed page is rung when it opens again.
- The greetings and wording have not been checked by native speakers.
- State prices come from a private website, not from the government, and the caller is told so.
- Government websites go down often. When one does, the operator tries another, and says so if it cannot get an answer.

## Troubleshooting

| Issue | What to check |
|---|---|
| Dependencies fail to install | Check that Node.js and npm are installed correctly, then try running npm install again. |
| Browser fails to launch | Run npm run setup to download the browser used by the operator. |
| Application fails to start | Check the terminal output for errors and verify that all setup steps are complete. |
| Sarvam API authentication fails | Make sure SARVAM_API_KEY is correctly configured in your .env file. |
| Microphone does not work | Check that microphone permission is enabled in your browser. |
| Tests fail | Run npm test and review the error output. |
| Type check fails | Run npm run check and review the reported errors. |

If the issue persists, report it in the project's GitHub repository.

## FAQ

### Which languages are supported?
The operator supports Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Gujarati, Bengali, Punjabi, Odia and English.

### Do I need a Sarvam API key?
Yes. Add your SARVAM_API_KEY to the .env file before starting the application.

### Can I use the application without speaking?
Yes. Press # on the call interface to type instead of speaking.

### Can I make calls using a real phone number?
Yes. The operator answers a real phone number through Sarvam Voice Agents. Our number is not published here, but you can [connect your own](docs/phone.md). Without one, use the web page.
