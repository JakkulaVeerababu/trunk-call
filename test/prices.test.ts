import assert from "node:assert/strict";
import { test } from "node:test";
import { isNoise } from "../src/call.ts";
import { closestSaid } from "../src/operator/answer.ts";
import { englishLetters } from "../src/operator/letters.ts";
import { asksAboutPast, currentPricePage, isPriceQuestion, newestAge, withKilos } from "../src/operator/prices.ts";
import { ageInDays } from "../src/operator/spoken.ts";

const NOW = new Date("2026-12-25T10:00:00Z");
const DOMMERU = { name: "Dommeru", district: "West Godavari", state: "Andhra Pradesh" };

test("village names keep their own letters in every script", () => {
  for (const [name, letters] of [
    ["దొమ్మేరు", "dommeru"],
    ["అంగళ్లు", "angallu"],
    ["ಮುಳಬಾಗಿಲು", "mulabagilu"],
    ["कलिकिरि", "kalikiri"],
    ["ગોંડલ", "gondal"],
    ["ਜ਼ੀਰਾ", "zira"],
    ["కఱివేపాకు rate", "karivepaku rate"],
  ] as const)
    assert.equal(englishLetters(name), letters);
});
test("a name a model changed is put back to what the caller said", () => {
  assert.equal(closestSaid("Dodameru", "dommeru vankaya rate enta"), "dommeru");
  assert.equal(closestSaid("Hyderabad", "vankaya rate enta"), null);
});
test("knows how old a price is, with its year", () => {
  assert.ok(ageInDays("Updated: 30 March 2009", NOW)! > 6000);
  assert.equal(ageInDays("Brinjal Nidadavolu ₹6,133 2026-07-23", NOW), 155);
  assert.equal(ageInDays("from 24 December to 26 December", NOW), -1);
  assert.equal(ageInDays("no date here", NOW), null);
  assert.equal(
    newestAge(
      "Brinjal\tA\t₹900\t2026-07-23\n\tBrinjal\tB\t₹950\t2026-12-24\nOnion\tA\t₹900\t2026-12-25",
      "Brinjals",
      NOW,
    ),
    1,
  );
});
test("an old mandi price is skipped for the district, then for the whole state", async () => {
  const pages = (district: string) => async (url: string) => ({
    text: url.includes("/today")
      ? "Andhra Pradesh today's Vegetable Price\n25/Dec/2026\nVegetable Price Retail Price Units\n\tBrinjal\t₹32\t₹35 - 42\t1kg"
      : url.endsWith("west-godavari")
        ? district
        : "Brinjal\tDommeru\t₹750\t30 March 2009",
  });
  const near = await currentPricePage(DOMMERU, "Brinjal", pages("Brinjal\tTanuku\t₹900\t2026-12-20"), NOW);
  assert.match(near!.url, /west-godavari$/);
  const state = await currentPricePage(DOMMERU, "Brinjal", pages("Brinjal\tTanuku\t₹900\t2026-07-23"), NOW);
  assert.match(state!.url, /market\/andhrapradesh\/today$/);
  assert.match(state!.note, /usual price in Andhra Pradesh/);
  assert.equal(await currentPricePage(DOMMERU, "Saffron", pages(""), NOW), null);
});
test("only questions about prices now need a current price", () => {
  assert.ok(isPriceQuestion("What is the price of brinjal in Dommeru?"));
  assert.ok(!isPriceQuestion("When does the train leave?"));
  assert.ok(asksAboutPast("onion price in March 2009") && !asksAboutPast("price of onion today"));
});
test("a quintal price is also given per kilo, worked out in code", () => {
  assert.match(withKilos("Onion is ₹1,180–₹1,580 per quintal, modal ₹1,230"), /about ₹12 per kg\.$/);
  assert.equal(withKilos("Brinjal is ₹32 per kg."), "Brinjal is ₹32 per kg.");
  // The day must never be taken for the price: 25 December once became ₹0.3 per kg.
  for (const [answer, kilo] of [
    ["Tomato at Mumbai Mandi was ₹1,500 per quintal (modal price, Local grade) on 25 December 2026.", 15],
    ["The modal price on 25 December 2026 was ₹1,500 per quintal.", 15],
    ["Tomato had an average price of 1,500 rupees per quintal on 25 December.", 15],
    ["On 25 December the usual rate in Mumbai was 1,500 per quintal.", 15],
    ["Tomato sold at ₹1,400 to ₹1,600 per quintal, modal price ₹1,500, on 25 December.", 15],
    ["Onion was Rs. 850 a quintal on 25 December.", 8.5],
    ["Tomato is ₹1,000 to ₹2,000 per quintal (modal ₹1,500) on 25 December 2026.", 15],
    ["Onion is ₹600–₹2,052 per quintal (average ₹1,700).", 17],
    ["Tomato is ₹1,000–₹2,000 per quintal (modal price: ₹1,500).", 15],
    ["₹1,700 per quintal (modal), with a range of ₹600 to ₹2,052.", 17],
    [
      "Brinjal: ₹2,500 minimum, ₹3,000 maximum and ₹2,800 modal per quintal. Another market had ₹2,000 per quintal.",
      28,
    ],
  ] as const)
    assert.ok(withKilos(answer).endsWith(` That is about ₹${kilo} per kg.`), withKilos(answer));
  const bare = "The modal price of 25 December is not known per quintal.";
  assert.equal(withKilos(bare), bare);
});
test("our own name heard in a silent room is not a question", () => {
  assert.ok(isNoise("Trunk call.") && isNoise("hmm") && !isNoise("trunk call number?") && !isNoise("అవును"));
});
