# Connecting a real phone number

Trunk Call works in a browser without any of this. With it, people can call from a keypad phone, give a missed call to be rung back for free, and get their "call me when" news by phone.

A **Sarvam Voice Agent** answers the phone. It listens and speaks, and nothing more. For every sentence it asks our server, and reads out our words. So a phone caller gets the same safety rules and the same proof checks as a browser caller.

```
phone ──► Voice Agent ──► POST /phone/turn ──► the operator (same code as the browser)
                     ◄── words to say ◄──
```

## 1. Before you start

- A phone number rented in the Voice Agents dashboard (Deploy → Phone Numbers). This needs KYC by the account owner.
- A public **https** address that leads to `PHONE_PORT` (8788), set as `PUBLIC_URL`. Only the phone line answers on that port. Do not make the main port public: anyone could then spend your credits. [A server that is always on](server.md) sets this up by itself.
- A long random `PHONE_SECRET` in `.env`. Without it every `/phone/` address answers 404.

## 2. Create the agent

Name: `Trunk Call`. Allow all the languages you want to serve. First message: the greeting of your main language. Instructions:

> You are the voice of a telephone operator. You never answer a question yourself, because you do not know the answers.
> 1. Whenever the caller says something, call `ask_operator` with their exact words in their own language.
> 2. Read the `say` text aloud word for word. Do not add, shorten or translate it.
> 3. If `status` is `working`, call `wait_for_operator` at once, and repeat until it is not `working`. If `say` is empty, stay silent.
> 4. If `status` is `listening`, let the caller speak.
> 5. If `status` is `ended`, say goodbye and hang up.
> Never ask for a password, PIN, OTP, card or Aadhaar number.

## 3. Add two API tools

Both are `POST`, with the header `x-phone-secret: <PHONE_SECRET>` and the longest allowed waiting time (30 seconds).

| Tool | Address | Body |
| --- | --- | --- |
| `ask_operator` | `PUBLIC_URL/phone/turn` | `interaction_id` (Interaction ID), `caller` (User Identifier), `language` (current language), `words` (what the caller said) |
| `wait_for_operator` | `PUBLIC_URL/phone/wait` | `interaction_id` (Interaction ID) |

Both answer `{"say": "...", "status": "working" | "listening" | "ended"}`.

## 4. Add the webhook

Send the end-of-call webhook to `PUBLIC_URL/phone/ended` with the same header. It closes the line, marks a promised call as delivered, and rings back missed calls.

Calls that we place name this webhook too, but without the header, so add a saved webhook with the header to the agent.

## 5. Let the server ring people

Fill in the `VOICE_…` lines in `.env` from the dashboard.

## If something is wrong

The server prints one line for each request from the phone, without what was said or who called.

| What happens | Likely reason |
| --- | --- |
| The call connects, but there is silence | Check the agent's text to speech model. Voice Agents stopped supporting Bulbul v3 on 30 November 2026, so choose v4. |
| The agent speaks, but knows nothing | The secret is wrong. The server prints `refused:` and what kind of wrong value came. |
| "The number does not exist" | Dial a landline number with its 0 or +91 in front. |

## Limits

- Only Indian mobile numbers are rung, and only the number that made the request.
- A missed call is returned at most once an hour for each number.
- Price and weather news rings between 7 in the morning and 9 at night.

## Try it without a phone

```sh
curl -X POST localhost:8787/phone/turn -H "x-phone-secret: $PHONE_SECRET" -H "content-type: application/json" \
  -d '{"interaction_id":"1","caller":"+919000000000","language":"Hindi","words":"गोंडल में प्याज का भाव क्या है?"}'
```
