import assert from "node:assert/strict";
import { test } from "node:test";
import { inNumberWords } from "../src/numbers-aloud.ts";
import { namedPriceAlert, offerModel, pricePrompt, priceThreshold } from "../src/operator/price-turn.ts";
import { changedSubject } from "../src/operator/quick-turn.ts";

test("amount parser independently recovers 1,800 whole spoken prices for three languages", () => {
  // Sweep scales and their joins, e.g. one lakh eleven thousand one hundred.
  for (const lang of ["en", "hi", "te"] as const) {
    for (let i = 1; i <= 600; i++) {
      const amount = i <= 100 ? i : i <= 199 ? (i - 100) * 1000 : i <= 298 ? (i - 199) * 100000 : i * 76543;
      const words = inNumberWords(amount, lang, i % 2 === 0);
      assert.equal(priceThreshold(words), amount, words);
    }
  }
});
test("whole amount replies include polite, mixed, Indian-grouped and native digit forms", () => {
  for (const [words, amount] of [
    ["అవునండి నలభై వేలు", 40000],
    ["40 వేలకి తగ్గితే కాల్ చేయండి", 40000],
    ["సరేనండి, నలభై వేల రూపాయలు", 40000],
    ["అవును అండి, ౪౦వేలు", 40000],
    ["కంటే తక్కువ 40 thousand", 40000],
    ["ఒక లక్ష ఇరవై ఐదు వేలు", 125000],
    ["हाँ जी, ६५ हजार", 65000],
    ["अगर इसका दाम चालीस हज़ार से कम हो तो मुझे फोन करें", 40000],
    ["जी हाँ, एक लाख बीस हजार", 120000],
    ["yes, ₹1,25,000", 125000],
    ["Okay, 40k", 40000],
    ["actually forty-two thousand", 42000],
    ["Please call me if it drops below ₹40,000", 40000],
  ] as const)
    assert.equal(priceThreshold(words), amount, words);
});
test("ambiguous replies, unrelated years and model corrections are not thresholds", () => {
  for (const words of [
    "",
    "no",
    "40,000 or 42,000",
    "₹1,00",
    "-40,000",
    "1.5 thousand",
    "40 thousand thousand",
    "20 thousand 5 lakh",
    "1000 thousand",
    "yes don't call me below 40k",
    "No 40,000",
    "never ₹40,000",
    "forty thousand?",
    "40,000 పెట్టవద్దు",
    "నలభై వేలు కాదు",
    "చెప్పు 500 మోడల్ గురించి",
    "40 हजार नहीं 45 हजार",
    "वापस फ़ोन मत करना",
    "What is the 2026 version?",
    "Call Mom tomorrow at 5",
    "cancel the price alert",
    "1 234",
    "9,99,99,99,999",
  ])
    assert.equal(priceThreshold(words), null, words);
});
test("for a product offer bind the full model, excluding second-hand or ambiguous price text", () => {
  for (const [answer, model] of [
    ["Example Laptop 500 costs Rs 59,999.", "Example Laptop 500"],
    ["The price of Samsung Galaxy Buds4 Pro is ₹14,999.", "Samsung Galaxy Buds4 Pro"],
    ["The Lenovo LOQ Ryzen 7 RTX 4050 is priced at ₹82,499.", "Lenovo LOQ Ryzen 7 RTX 4050"],
    ["Laptop 500 or Laptop 750 costs ₹55,000.", null],
    ["The EMI for iPhone 17 is ₹5,000.", null],
    ["It costs 3,499 rupees.", null],
    ["Call me when you have an answer.", null],
  ] as const)
    assert.equal(offerModel(answer), model, answer);
});
test("a self-contained product command needs a subject, direction and amount", () => {
  for (const words of [
    "Call me if Example Laptop 500 drops below ₹40,000",
    "Example Laptop 500 ధర 40 వేలకి తగ్గితే కాల్ చేయండి",
    "अगर Example Laptop 500 की कीमत चालीस हजार से कम हो तो मुझे फोन करना",
  ])
    assert.deepEqual(namedPriceAlert(words), { item: "Example Laptop 500", number: 40000 }, words);
  for (const words of [
    "Call me about Laptop 500",
    "Call me when the price drops",
    "Never call me if Laptop 500 is below 40000",
    "Call me if Laptop 500 and Laptop 750 are below ₹40000",
    "Call me if Laptop 500 is below ₹40000 or ₹42000",
    "Call me if Laptop 500 is above ₹40000",
  ])
    assert.equal(namedPriceAlert(words), null, words);
});
test("recognize stale questions even when the suggested callback is said before the price", () => {
  for (const phrase of [
    "At what price should I ring you?",
    "Should I notify you if it falls below a certain amount?",
    "What amount do I set?",
    "ధర ఎంతకు తగ్గితే మీకు ఫోన్ చేయాలి?",
    "మీకు కాల్ చేయడానికి ఎంతకి తగ్గాలి?",
    "ఎన్ని రూపాయలకి మీకు కాల్ చేయాలి?",
    "किस कीमत पर फोन करूँ?",
    "मैं आपको कितने रुपये पर कॉल करूँ?",
  ])
    assert.ok(pricePrompt(phrase), phrase);
  for (const phrase of ["Which channel?", "कितने बजे फोन करूँ?", "ఛానల్ పేరు ఏమిటి?", "Do you want me to keep looking?"])
    assert.ok(!pricePrompt(phrase), phrase);
});
test("only unambiguous public corrections get the instant restart", () => {
  for (const words of [
    "No, I meant Mohan Tech in Telugu",
    "అది వద్దు. Ravi Tech in Telugu గురించి చెప్పు.",
    "नहीं, मेरा मतलब HP Victus Ryzen 5 RTX 3050 specs",
  ])
    assert.ok(changedSubject(words)?.readOnlyWeb, words);
  for (const words of [
    "No, I will wait",
    "Cancel the old alert",
    "Never mind, call Mom",
    "అది కాదు. రేపు కాల్ చేయండి.",
    "No, I meant tell me his number",
  ])
    assert.equal(changedSubject(words), null, words);
});
