import assert from "node:assert/strict";
import { test } from "node:test";
import { numbersOff } from "../src/operator/numbers.ts";

const now = new Date("2026-12-26T06:00:00Z");
const gold = "On 26 December 2026 gold is ₹11,840 per gram, or ₹1,29,160 per 10 grams.";

test("numbers that match in any Indian script and grouping are accepted", () => {
  for (const [spoken, answer] of [
    ["26 డిసెంబర్‌న బంగారం గ్రాముకు 11,840 రూపాయలు, 10 గ్రాములకు 1,29,160 రూపాయలు.", gold],
    ["सोना ११,८४० रुपये प्रति ग्राम है।", gold],
    ["Gold is 11840 rupees for 1 gram, that is 1 lakh 29 thousand 160 for 10 grams.", gold],
    ["ఒక కుటుంబానికి 5 లక్షల రూపాయలు", "Cover of ₹5 lakh per family"],
    ["5,00,000 रुपये तक", "Cover of ₹5 lakh per family"],
    ["6 হাজার টাকা", "₹6,000 per year"],
    ["శాతం 32.50 రూపాయలు, అంటే 32 రూపాయలు", "₹32.50 per kg"],
    ["It leaves at 6 in the evening", "It leaves at 18:00 IST"],
    ["సాయంత్రం 6:30 కి", "Departs 18:30"],
    ["PIN code 5 1 7 3 2 5", "The PIN code is 517325"],
    ["ఈ రోజు 26 డిసెంబర్ 2026 నాటికి ఆయనే ముఖ్యమంత్రి", "The Chief Minister is Revanth Reddy"],
    ["32, 35, 42 rupees", "₹32, retail ₹35 to ₹42"],
  ] as const) assert.equal(numbersOff(spoken, answer, now), null, spoken);
});

test("a changed, invented or badly spelled number is caught without any model", () => {
  for (const [spoken, answer] of [
    ["11,480 రూపాయలు", gold],
    ["Gold is one thousand one thousand eight hundred and forty rupees per gram", gold],
    ["పదకొండు వేల ఎనిమిది వందల రూపాయలు", gold],
    ["5 రూపాయలు", "Cover of ₹5 lakh per family"],
    ["60 हज़ार रुपये", "₹6,000 per year"],
    ["It leaves at 7 in the evening", "It leaves at 18:00 IST"],
    ["PIN code 5 1 7 3 5 2", "The PIN code is 517325"],
    ["24 డిసెంబర్‌న 32 రూపాయలు", "On 26 December 2026 it is ₹32"],
  ] as const) assert.ok(numbersOff(spoken, answer, now), spoken);
});
test("a small number in words may be said as a digit", () => {
  const answer = "Farmers get ₹6,000 a year in three instalments of ₹2,000.";
  assert.equal(numbersOff("ఏడాదికి ₹6,000, 3 విడతల్లో ₹2,000 చొప్పున.", answer), null);
  assert.match(numbersOff("ఏడాదికి ₹6,000, 4 విడతల్లో.", answer) ?? "", /number 4/);
});
test("rupees and paise may be said apart, and wrong paise are still caught", () => {
  const answer = "The average tomato price is ₹33.07 per kg.";
  assert.equal(numbersOff("33 rupees 7 paise a kilo", answer), null);
  assert.match(numbersOff("33 rupees 70 paise a kilo", answer) ?? "", /number 70/);
  assert.equal(numbersOff("33 rupees 50 paise", "It costs ₹33.5 per kg."), null);
});
