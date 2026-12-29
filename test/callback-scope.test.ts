import assert from "node:assert/strict";
import { test } from "node:test";
import { rainConfirmation, reminderSubject, scopeRainAlert } from "../src/delegation.ts";
import { dayAsked } from "../src/operator/forecast.ts";
import { inIndia } from "../src/when.ts";

const now = inIndia("2026-12-31", "23:45")!;
const alert = {
  test: "happens",
  about: "rain in Bhavnagar on 2 January 2027",
  goal: "Will it rain in Bhavnagar on the day after today?",
};

test("rolling rain checks stay one day ahead of the actual lookup across midnight IST", () => {
  for (const words of [
    "Rain the next day",
    "अगले दिन बारिश",
    "మరుసటి రోజు వర్షం",
    "அடுத்த நாள் மழை",
    "ಮರುದಿನ ಮಳೆ",
    "പിറ്റേന്ന് മഴ",
    "दुसऱ्या दिवशी पाऊस",
    "બીજા દિવસે વરસાદ",
    "পরের দিন বৃষ্টি",
    "ਅਗਲੇ ਦਿਨ ਮੀਂਹ",
    "ପରଦିନ ବର୍ଷା",
  ]) {
    const scoped = scopeRainAlert(words, alert, now);
    assert.ok(scoped, words);
    assert.equal(scoped.deadline, undefined);
    assert.equal(scoped.about, "rain in Bhavnagar the next day");
    assert.equal(dayAsked(scoped.goal, new Date(now))?.day.getTime(), Date.UTC(2027, 0, 1));
    assert.equal(dayAsked(scoped.goal, new Date(now + 3_600_000))?.day.getTime(), Date.UTC(2027, 0, 2));
  }
});

test("an explanatory date cannot duplicate the forecast day in the saved text", () => {
  for (const suffix of [", which is 31 December 2026", " (2026-12-31)", ", Thursday, 31 December 2026"]) {
    const scoped = scopeRainAlert("બીજા દિવસે વરસાદ", {
      test: "happens",
      about: "rain in Bhavnagar the next day" + suffix,
      goal: "Will it rain in Bhavnagar tomorrow" + suffix + "?",
    });
    assert.deepEqual(scoped, { about: "rain in Bhavnagar the next day", goal: "Will it rain in Bhavnagar tomorrow?" });
  }
});

test("plain rain readbacks keep the saved place and respect qualifiers", () => {
  const task = { siteId: "villageweather", search: "Puri", goal: "Will it rain in Puri tomorrow?" };
  for (const lang of ["hi", "te", "ta", "kn", "ml", "mr", "gu", "bn", "pa", "od", "en"]) {
    const about = "rain in Puri the next day";
    const rolling = rainConfirmation(lang, about, task, false);
    const fixed = rainConfirmation(lang, about, task, true);
    assert.ok(rolling?.includes("Puri") && fixed?.includes("Puri"), lang);
    assert.notEqual(rolling, fixed);
    assert.equal(rainConfirmation(lang, "heavy rain in Puri tomorrow", task, true), null);
    assert.equal(rainConfirmation(lang, about, { ...task, goal: "Heavy rain in Puri tomorrow?" }, false), null);
    assert.equal(rainConfirmation(lang, about, { ...task, search: "Raipur" }, false), null);
  }
});

test("a tomorrow-only alert expires before its forecast can shift to another day", () => {
  for (const goal of [
    "Rain in Bhavnagar on the next day?",
    "Rain in Bhavnagar on January 2nd, 2027?",
    "Rain in Bhavnagar on 2027-01-02?",
    "Rain in Bhavnagar on 02/01/2027?",
    "Rain in Bhavnagar tomorrow or the day after tomorrow?",
    "Rain in Bhavnagar?",
  ]) {
    const scoped = scopeRainAlert("કાલે વરસાદ પડશે તો મને ફોન કરજો.", { ...alert, goal }, now);
    assert.equal(scoped?.deadline, inIndia("2027-01-01", "00:00"));
    assert.equal(scoped?.goal, "Rain in Bhavnagar tomorrow?");
  }
});

test("do not retime an explicit date, multiple days, other events or one-off answers", () => {
  for (const words of [
    "Rain tomorrow and the day after",
    "Rain the day after tomorrow",
    "Rain the next day or next week",
    "Rain tomorrow, 1 January",
    "Rain on 2 January",
    "Call me when the results are out tomorrow",
    "કાલે અને પરમ દિવસે વરસાદ",
  ])
    assert.equal(scopeRainAlert(words, alert, now), null, words);
  assert.equal(scopeRainAlert("Rain tomorrow", { ...alert, test: "answer" }, now), null);
});

test("preserve explicit medicine purchases across languages and keep other subjects unchanged", () => {
  for (const words of [
    "buy some medicine",
    "दवा खरीदने",
    "మందులు కొనమని",
    "மருந்து வாங்கணும்னு",
    "ಔಷಧಿ ಖರೀದಿಸಲು",
    "മരുന്ന് വാങ്ങാൻ",
    "औषध विकत घ्यायला",
    "દવા ખરીદવાનું",
    "ওষুধ কেনার",
    "ਦਵਾਈ ਖਰੀਦਣ",
    "ଔଷଧ କିଣିବାକୁ",
  ]) {
    assert.equal(
      reminderSubject(words, "collect the medicine from the pharmacy"),
      "buy the medicine from the pharmacy",
      words,
    );
    assert.equal(reminderSubject(words, "take medicine"), "buy medicine", words);
    assert.equal(reminderSubject(words, "pick up medicines"), "buy medicines", words);
  }
  for (const words of ["take medicine", "दवा लेने", "don't buy medicine", "buy tickets and take medicine"])
    assert.equal(reminderSubject(words, "take medicine"), "take medicine");
  assert.equal(reminderSubject("buy medicine", "take my child to get medicine"), "take my child to get medicine");
});
