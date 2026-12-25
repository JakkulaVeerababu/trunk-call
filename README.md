# Trunk Call

**The whole internet, one phone call away.** You call, say what you need in your own language, and an AI operator uses real websites for you while you stay on the line.

Built for the Sarvam Year-End Hackathon 2026, Stop Procrastinating track: *an agent that gets everyday tasks done for you.*

## Why

People put off small online jobs because the websites are hard: English menus, tiny forms, slow portals. More than 200 million people in India use a feature phone and cannot open those websites at all. Everyone knows how to make a phone call.

## What it does

1. You ask, in any of 11 languages: "What is the price of tomatoes today?"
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

## Safety

Every action passes a gate before it happens ([`src/operator/gate.ts`](src/operator/gate.ts)):

- **Fixed rules first.** Passwords, one-time codes, CAPTCHAs, bank details and identity numbers are never filled in. No model can overrule this.
- **Then Sarvam Prism** scores whether a click would change something in the real world or share personal details. If so, the operator asks you, and only a clear yes counts.
- **Doubt means ask.** If Prism cannot be reached, anything that is not a plain lookup needs your permission.
- **Public sites only.** The browser can open only listed public websites. Sites that refuse automated visitors are left out.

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
| Telugu | Tomato price today | Department of Consumer Affairs |
| Malayalam | Tomato price in Palakkad market | VFPCK, Kerala |
| Hindi | When train 12760 leaves Hyderabad | etrain.info |
| English | Temperature in Delhi now | India Meteorological Department |

An answer usually takes 20 to 45 seconds, mostly spent waiting for the website, and costs under ₹1.50 in Sarvam credits.

Known gaps: finding a train by name alone is slow and can fail, Jan Aushadhi lookups are untested, and the other languages have not been tried on full calls or checked by native speakers.

Next: a real phone number with Sarvam Voice Agents, reading PDF notices with Document AI, callbacks for slow jobs, and success rates measured per language.

Government websites go down often. When one does, the operator tries another, and says so if it cannot get an answer.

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