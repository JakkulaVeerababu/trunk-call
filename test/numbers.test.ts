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
  ] as const)
    assert.equal(numbersOff(spoken, answer, now), null, spoken);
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
  ] as const)
    assert.ok(numbersOff(spoken, answer, now), spoken);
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
test("words that only begin like a number word are not numbers", () => {
  const forecast =
    "On Monday, 28 December, no rain is expected in Gondal, Gujarat. The temperature will be between 14 and 29 degrees.";
  for (const [spoken, answer] of [
    ["સોમવાર, 28 ડિસેમ્બરે ગોંડલમાં વરસાદની શક્યતા નથી. તાપમાન 14 થી 29 ડિગ્રી રહેશે.", forecast],
    ["शेवटची तारीख 15 जानेवारी आहे. शेतकरी अर्ज करू शकतात.", "The last date is 15 January. Farmers can apply."],
    ["వందే భారత్ 6:10కి బయలుదేరుతుంది.", "The Vande Bharat leaves at 06:10. Train number 20833."],
    ["తల్లికి వందనం కింద ₹15,000 వస్తాయి.", "Under Talliki Vandanam ₹15,000 is paid."],
    ["ಲಕ್ಷಣಗಳು 5 ದಿನ ಇರುತ್ತವೆ.", "The symptoms last 5 days."],
    ["हजारीबाग में 12 डिग्री", "It is 12 degrees in Hazaribagh."],
    ["আর্দ্রতা 80 শতাংশ", "Humidity is 80%."],
    ["সুদের হার ৭.১ শতাংশ", "The interest rate is 7.1%."],
  ] as const)
    assert.equal(numbersOff(spoken, answer, now), null, spoken);
  assert.ok(numbersOff("আর্দ্রতা 8 শতাংশ", "Humidity is 80%.", now), "a wrong percentage is still caught");
  assert.ok(numbersOff("পাঁচ শত টাকা", "It costs ₹500.", now), "a long number in words is still sent back");
});
test("lakh crore, million, Cr and places in words keep their size", () => {
  const budget = "India's budget is ₹50.65 lakh crore.";
  for (const [spoken, answer] of [
    ["భారత బడ్జెట్ 50.65 లక్షల కోట్ల రూపాయలు", budget],
    ["50.65 लाख करोड़ रुपये", budget],
    ["50.65 lakh crore rupees", budget],
    ["6 करोड़ 80 लाख लोग", "About 68 million people live there."],
    ["500 करोड़ रुपये", "It cost ₹500 Cr."],
    ["75 हज़ार करोड़ रुपये", "It cost ₹75,000 crore."],
    ["2-வது இடத்தில் Anil, 3-வது Jaya.", "Second is Anil. Third is Jaya."],
    ["ప్రతి 15 నిమిషాలకు", "A bus leaves every fifteen minutes."],
  ] as const)
    assert.equal(numbersOff(spoken, answer, now), null, spoken);
  assert.ok(numbersOff("50 लाख रुपये", "It is ₹50 lakh crore.", now));
  assert.ok(numbersOff("5.65 लाख करोड़ रुपये", budget, now));
});
test("a full hour and a number read digit by digit are right, a changed digit is not", () => {
  const helpline = "Call 1800-425-0082. The ambulance is 108. The PIN code is 533432.";
  for (const [spoken, answer] of [
    ["సాయంత్రం 6:00 గంటలకు", "It leaves at 6 PM."],
    ["1 8 0 0 4 2 5 0 0 8 2", helpline],
    ["1 0 8", helpline],
    ["533 432", helpline],
    ["5, 3, 3, 4, 3, 2", helpline],
  ] as const)
    assert.equal(numbersOff(spoken, answer, now), null, spoken);
  for (const wrong of ["1 0 9", "533 423", "5, 3, 3, 4, 3, 7"]) assert.ok(numbersOff(wrong, helpline, now), wrong);
});
