import assert from "node:assert/strict";
import { test } from "node:test";
import type { Judge } from "../src/operator/gate.ts";
import { ageInDays, misspoken } from "../src/operator/spoken.ts";
import { keepsName, withLocalName } from "../src/wording.ts";

const now = new Date("2026-12-25T10:00:00Z");
const judge = (scores: Record<string, number>): Judge =>
  (async (_state: string, questions: object) =>
    Object.fromEntries(Object.keys(questions).map((key) => [key, scores[key] ?? 0.02]))) as Judge;

test("knows an older date in every form a website uses", () => {
  for (const text of ["As on 24/12/2026", "December 21, 2026", "on 21st December", "2026-12-24", "Dec 24"])
    assert.equal((ageInDays(text, now) ?? 0) > 0, true, text);
  for (const text of [
    "tomorrow, Saturday 26 December",
    "on 2 January",
    "from 24 December to 26 December",
    "on 25 December 2026 at 14:30",
    "2026-12-25",
    "leaves at 18:00",
    "Rs 25 per kg",
    "in the market 30 rupees",
    "platform 5",
  ])
    assert.equal((ageInDays(text, now) ?? 0) > 0, false, text);
});
test("an older answer must be spoken with its date", async () => {
  assert.match(
    (await misspoken(
      "Tomato is 33 rupees today",
      "On 24/12/2026 tomato is 33",
      "English",
      judge({ dated: 0.1 }),
      now,
    ))!,
    /which day/,
  );
  assert.equal(
    await misspoken("Tomato was 33 on the 24th", "On 24/12/2026 tomato is 33", "English", judge({ dated: 0.9 }), now),
    null,
  );
  assert.equal(await misspoken("It leaves at six", "It leaves at 18:00", "English", judge({ dated: 0.1 }), now), null);
});
test("a day since when something holds is not the day of the information", async () => {
  for (const answer of [
    "Revanth Reddy is the Chief Minister, in office since 7 December 2023",
    "Farmers get ₹6,000 a year since 24 February 2019",
  ])
    assert.equal(await misspoken("ok", answer, "Telugu", judge({ dated: 0.1 }), now), null, answer);
  assert.match(
    (await misspoken("సెప్టెంబర్ నుండి", "Cover for all since September 2024", "Telugu", judge({ moved: 0.9 }), now))!,
    /date/,
  );
});
test("maund is never allowed to stand in for quintal", async () => {
  assert.match((await misspoken("পাইকারি দাম মণ প্রতি ২,৬০০ টাকা", "2600 per quintal", "Bengali", judge({}), now))!, /unit/);
  assert.equal(await misspoken("সাধারণ দাম কুইন্টাল প্রতি ২,৬০০ টাকা", "2600 per quintal", "Bengali", judge({}), now), null);
});
test("if the check itself is down, the wording is not trusted", async () => {
  const down = (async () => {
    throw new Error("offline");
  }) as unknown as Judge;
  assert.match((await misspoken("33", "33", "English", down, now))!, /could not be checked/);
});

test("the caller's own spelling of their place goes into the words", () => {
  const swap = (english: string, local: string) => withLocalName(english, local);
  assert.equal(
    swap("The price of Brinjal in Dodmeru on 25 December 2026", "దొమ్మేరు"),
    "The price of Brinjal in దొమ్మేరు on 25 December 2026",
  );
  assert.equal(
    swap("The usual price in Andhra Pradesh, not only in Dommeru.", "దొమ్మేరు"),
    "The usual price in Andhra Pradesh, not only in దొమ్మేరు.",
  );
  assert.equal(swap("Trains from Gomati Nagar on 5 June", "गोमती नगर"), "Trains from गोमती नगर on 5 June");
  assert.equal(swap("On 5 June in Pune", "पुणे"), "On 5 June in पुणे");
  for (const nothing of ["", "Dommeru", "లో"]) assert.equal(swap("In Dommeru", nothing), "In Dommeru");
  assert.ok(keepsName("దొమ్మేరులో వంకాయ", "దొమ్మేరు") && keepsName("കോട്ടയത്ത് മഴ", "കോട്ടയം"));
  assert.ok(!keepsName("கத்திரிகல்ல மட்டும்", "கழுகுமலை"));
});
test("a reading of the last weeks is never spoken as today's, whatever it measures", async () => {
  for (const answer of [
    "The AQI in Delhi was 320 on 23 December 2026.",
    "The Srisailam dam gates were closed on 23 December 2026.",
    "The onion price in Gondal after the rain on 23 December 2026 was ₹22 per kg.",
  ])
    assert.match((await misspoken("ok", answer, "Telugu", judge({ dated: 0.1 }), now)) ?? "", /which day/, answer);
});
