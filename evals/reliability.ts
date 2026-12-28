/**
 * Deterministic transcript checks. All times are computed independently of the
 * parser. No credentials, audio, live market data, browser or call transport.
 */
import assert from "node:assert/strict";
import { priceScopeProblem, statePage, statePriceAnswer } from "../src/operator/prices.ts";
import { phoneTime } from "../src/phone-time.ts";
import { sameSentence } from "../src/turn-taking.ts";

const minute = 60_000;
const tonight = Date.parse("2026-01-16T00:00:00+05:30");
const now = tonight - 2 * minute + 35_000;
const nativeDigits = (s: string, zero: string) =>
  s.replace(/\d/g, (n) => String.fromCharCode(zero.charCodeAt(0) + Number(n)));
const seen = new Set<string>();
const count = { clocks: 0, elapsed: 0, declined: 0, distinctTurns: 0, prices: 0 };
function expect(text: string, at: number | null, kind: "clocks" | "elapsed" | "declined") {
  assert.ok(!seen.has(text), text);
  seen.add(text);
  assert.deepEqual(phoneTime(text, now), { at, hangUp: false }, text);
  count[kind]++;
}

// Every minute of the next IST day, including the midnight/noon transition.
for (let t = 0; t < 1440; t++) {
  const h = Math.floor(t / 60),
    m = t % 60;
  const clock = String(h % 12 || 12) + ":" + String(m).padStart(2, "0");
  const part = h < 12 ? "am" : "pm";
  for (const words of [
    "Call me tomorrow at " + clock + " " + part,
    "రేపు " + nativeDigits(clock, "౦") + " " + (h < 12 ? "ఏఎం" : "పీఎం") + " కి ఫోన్ చేయండి",
    "कल " + nativeDigits(clock, "०") + " " + part + " बजे फोन करना",
  ])
    expect(words, tonight + t * minute, "clocks");
  for (const words of [
    "Don't call me tomorrow at " + clock + " " + part,
    "రేపు " + nativeDigits(clock, "౦") + " " + part + " కి ఫోన్ చేయవద్దు",
    "कल " + nativeDigits(clock, "०") + " " + part + " बजे कॉल मत करना",
  ])
    expect(words, null, "declined");
}
for (let n = 1; n <= 999; n++) {
  const te = nativeDigits(String(n), "౦"),
    hi = nativeDigits(String(n), "०");
  for (const words of [
    "Call me back in " + n + " minutes",
    "నాకు " + te + " నిమిషాల తర్వాత ఫోన్ చేయండి",
    "मुझे " + hi + " मिनट बाद कॉल करो",
  ])
    expect(words, now + n * minute, "elapsed");
  const first = "Remind me in " + n + " minutes to check the market";
  const second = "Remind me in " + (n + 1) + " minutes to check the market";
  assert.equal(sameSentence({ words: first, at: now }, second, now + 1700), false, second);
  count.distinctTurns++;
}

// Change the numerical evidence, keeping the three price columns distinct.
const state = "Andhra Pradesh",
  goal = "What is the retail price of brinjal in Dommeru?";
const date = new Date("2026-12-25T06:00:00Z"),
  url = statePage(state);
for (let n = 10; n < 110; n++) {
  const text = [
    "Andhra Pradesh today's Vegetable Price",
    "Select Date: < 25/Dec/2026",
    "Vegetable Price Retail Price Units",
    "Brinjal ₹" + n + " ₹" + (n + 3) + " - " + (n + 10) + " 1kg",
  ].join("\n");
  const result = statePriceAnswer("Brinjal", text, state, goal, date);
  assert.ok(result);
  assert.ok(result.answer.includes("₹" + (n + 3) + " to ₹" + (n + 10) + " per kg"), result.answer);
  assert.equal(priceScopeProblem(goal, result.answer, result.quotes, url, state, date), null);
  assert.ok(priceScopeProblem(goal, result.answer, result.quotes, url, "Telangana", date));
  assert.ok(priceScopeProblem("Brinjal mandi rate", result.answer, result.quotes, url, state, date));
  count.prices++;
}
const total = Object.values(count).reduce((a, b) => a + b, 0);
console.log("Passed", total, "generated offline cases", count);
