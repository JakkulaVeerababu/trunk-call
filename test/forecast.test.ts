import assert from "node:assert/strict";
import { test } from "node:test";
import { answerDeps, prepare } from "../src/operator/answer.ts";
import { choosePlace, dayAsked, forecastAnswer, rainProofProblem } from "../src/operator/forecast.ts";
import { type Ask, weatherCentre } from "../src/operator/hospitals.ts";
import { quickTask } from "../src/operator/quick-turn.ts";

const now = new Date("2026-12-26T08:00:00+05:30");
test("a fallback cannot use today's zero as the proof of a dry tomorrow", () => {
  const check = (body: string, proof = "Precipitation 0mm") =>
    rainProofProblem("rain tomorrow", "No rain expected", ["Sunday 27 Dec.", proof], body, now);
  assert.ok(check(text));
  assert.ok(check(text.replace("1.8mm", "0mm"), "Precipitation"));
  assert.equal(check(text.replace("1.8mm", "0mm")), null);
});
test("a state prefix is normalized, never a foreign country or conflicting district", () => {
  const place = { name: "Lachung", state: "Sikkim", district: "North Sikkim" };
  const href = "/en/forecast/daily-table/2-1265346/India/State%20of%20Sikkim/North%20District/Lachung";
  assert.equal(choosePlace([href], "Lachung", place), href);
  assert.equal(choosePlace([href.replace("North", "South")], "Lachung", place), null);
  assert.equal(choosePlace(["https://example.org" + href], "Lachung", place), null);
});

test("weather can use a confirmed state for a region without an exact postal listing", async () => {
  const deps = answerDeps({
    findPlaces: async () => [],
    findClosest: async () => assert.fail("no guesses"),
    findForecast: async () => null,
  });
  const task = { search: "Nubra", state: "Ladakh", goal: "Rain in Nubra, Ladakh tomorrow?" };
  const weather = await prepare({ ...task, siteId: "villageweather" }, deps);
  assert.deepEqual(weather.places, [{ name: "Nubra", state: "Ladakh", district: "" }]);
  const pin = await prepare({ ...task, goal: "PIN of Nubra, Ladakh?", siteId: "pincodes" }, deps);
  assert.match(pin.clarify ?? "", /local post office/);
  const ambiguous = await prepare(
    { siteId: "pincodes", search: "Rampur", goal: "PIN of Rampur, Bihar?" },
    answerDeps({
      findPlaces: async () =>
        ["123456", "123457"].map((pincode) => ({ name: "Rampur", district: "Gaya", state: "Bihar", pincode })),
    }),
  );
  assert.match(ambiguous.clarify ?? "", /Several PINs/);
});

test("only the matching PIN may disambiguate a village after a district split", async () => {
  const place = { name: "Jogipet", state: "Telangana", district: "Medak" };
  const map: Ask = async () =>
    [
      {
        name: "Jogipet",
        type: "village",
        lat: "17.866",
        lon: "79.877",
        address: { state: "Telangana", state_district: "Warangal", postcode: "506332" },
      },
      {
        name: "Jogipet",
        type: "village",
        lat: "17.837",
        lon: "78.073",
        address: { state: "Telangana", state_district: "Sangareddy", postcode: "502270" },
      },
    ] as never;
  assert.equal(await weatherCentre(place, map), null);
  assert.equal((await weatherCentre({ ...place, pincode: "502270" }, map))?.district, "Sangareddy");
  assert.equal(await weatherCentre({ ...place, state: "Bihar", pincode: "502270" }, map), null);
});

test("an extra vowel in a spoken Mulbagal request keeps the same place and forecast day", () => {
  const request = quickTask("ಮುಳುಬಾಗಿಲಿನಲ್ಲಿ ನಾಳೆ ಮಳೆ ಬರುತ್ತಾ?");
  assert.equal(request?.search, "Mulbagal");
  assert.deepEqual(request, quickTask("ಮುಳಬಾಗಿಲಿನಲ್ಲಿ ನಾಳೆ ಮಳೆ ಬರುತ್ತಾ?"));
  assert.equal(quickTask("ಮುಳುಬಾಗಿಲಿನಲ್ಲಿ ನಾಳೆ ಮಳೆ ಬರುತ್ತಾ ಅಥವಾ ನಾಡಿದ್ದು?"), null);
});

test("local weather phrases preserve the date and reject compound requests", () => {
  assert.equal(quickTask("ಮೂಳಬಾಗಿಲಿನಲ್ಲಿ ನಾಳೆ ಮಳೆ ಬರುತ್ತಾ?")?.search, "Mulbagal");
  assert.equal(quickTask("ಮುಳಬಾಗಿಲಿನಲ್ಲಿ ನಾಳೆ ಮಳೆ ಬರುತ್ತಾ?")?.search, "Mulbagal");
  assert.equal(quickTask("महमूदाबाद में कल बारिश होगी क्या?")?.search, "Mahmudabad");
  assert.equal(quickTask("अक्कलकुव्यात उद्या पाऊस पडेल का?")?.search, "Akkalkuwa");
  assert.equal(quickTask("अक्कलकुव्यात उद्या पाऊस पडेल का आणि परवा?"), null);
});
const text = [
  "Menu",
  "Lucknow",
  "Regional capital, Lucknow District, Uttar Pradesh (India), elevation 127 m",
  "Current conditions",
  "22° Feels like 22°",
  "Precipitation",
  "0mm",
  "Weather forecast for the next 9 days",
  "Today 26 Dec.",
  "Maximum minimum temperature:",
  "26°/17°",
  "Precipitation",
  "0mm",
  "Wind:",
  "2",
  "m/s",
  "Sunday 27 Dec.",
  "Maximum minimum temperature:",
  "22°/15°",
  "Precipitation",
  "1.8mm",
  "Wind:",
  "3",
  "m/s",
  "Monday 28 Dec.",
  "Maximum minimum temperature:",
  "24°/-1°",
  "Precipitation",
  "0mm",
  "Wind:",
  "2",
  "m/s",
  "Updated 06:46.",
].join("\n");

test("one day is read from its own rows, never from the next day or the current weather", () => {
  const tomorrow = forecastAnswer("Will it rain in Lucknow tomorrow?", text, now)!;
  assert.equal(
    tomorrow.answer,
    "On Sunday, 27 December, 1.8 mm of rain is expected in Lucknow, Uttar Pradesh. The temperature will be between 15 and 22 degrees.",
  );
  assert.ok(tomorrow.quotes.every((quote) => text.replace(/\n/g, " ").includes(quote)));
  assert.match(
    forecastAnswer("What is the weather in Lucknow today?", text, now)!.answer,
    /^On Saturday, 26 December, no rain is expected .* between 17 and 26/,
  );
  assert.match(
    forecastAnswer("Will it rain on Monday in Lucknow?", text, now)!.answer,
    /28 December, no rain .* between -1 and 24/,
  );
  for (const goal of [
    "Will it rain this week?",
    "What is the temperature now?",
    "Will it rain tomorrow evening?",
    "Will it rain on 5 January?",
    "Any cyclone warning today?",
    "Who is the mayor today?",
  ])
    assert.equal(forecastAnswer(goal, text, now), null, goal);
  assert.equal(forecastAnswer("Will it rain tomorrow?", text.replace("1.8mm", "–"), now), null);
  assert.equal(forecastAnswer("Will it rain tomorrow?", text.replace("Precipitation\n1.8mm", ""), now), null);
  assert.equal(forecastAnswer("Will it rain tomorrow?", text.replace("1.8mm", "1.8mm\nPrecipitation\n0mm"), now), null);
  assert.equal(forecastAnswer("Will it rain today?", text, now)?.quotes.at(-1), "Precipitation 0mm");
  assert.equal(forecastAnswer("Will it rain tomorrow?", text.replace("(India)", "(Canada)"), now), null);
});

test("a village without a page of its own is read by its position, and named with its district", () => {
  const byPosition = text.split("\n").slice(3).join("\n").replace("Today", "Saturday");
  const village = { name: "Dommeru", district: "West Godavari", state: "Andhra Pradesh" };
  assert.equal(forecastAnswer("Will it rain today?", byPosition, now), null);
  assert.equal(
    forecastAnswer("Will it rain today?", byPosition, now, village)!.answer,
    "On Saturday, 26 December, no rain is expected in Dommeru, West Godavari district, Andhra Pradesh. The temperature will be between 17 and 26 degrees.",
  );
});

test("the day is worked out in Indian time, also around New Year", () => {
  assert.equal(dayAsked("rain today", new Date("2026-12-26T19:00:00Z"))!.label, "Today 27 Dec.");
  assert.equal(dayAsked("rain tomorrow", new Date("2026-12-31T10:00:00Z"))!.label, "Friday 1 Jan.");
  assert.equal(dayAsked("rain the day after tomorrow", now)!.label, "Monday 28 Dec.");
  assert.equal(dayAsked("rain on 27th December", now)!.label, "Sunday 27 Dec.");
});

test("only the place in the right state and district is chosen", () => {
  const link = (...parts: string[]) =>
    `https://www.yr.no/en/forecast/daily-table/2-1/${parts.map(encodeURIComponent).join("/")}`;
  const lucknow = { name: "Lucknow", district: "Lucknow", state: "Uttar Pradesh" };
  const right = link("India", "Uttar Pradesh", "Lucknow District", "Lucknow");
  assert.equal(choosePlace([link("Canada", "Ontario", "Huron County", "Lucknow"), right], "Lucknow", lucknow), right);
  assert.equal(choosePlace([link("Canada", "Ontario", "Huron County", "Lucknow")], "Lucknow", lucknow), null);
  const two = [link("India", "Bihar", "Patna", "Rampur"), link("India", "Bihar", "Gaya", "Rampur")];
  assert.equal(choosePlace(two, "Rampur", { name: "Rampur", district: "Gaya", state: "Bihar" }), two[1]);
  assert.equal(choosePlace(two, "Rampur", { name: "Rampur", district: "Siwan", state: "Bihar" }), null);
});
test("a question about two days, a past day or tonight is not answered from one day's row", () => {
  for (const goal of [
    "Will it rain today or tomorrow?",
    "rain tomorrow and the day after tomorrow",
    "rain on Monday or Tuesday",
    "rain from Monday to Wednesday",
    "rain between today and Monday",
    "rain on 27 or 28 December",
    "rain on 27-28 December",
    "Did it rain last Friday?",
    "Will it rain next Saturday?",
    "Will it rain tonight?",
  ])
    assert.equal(dayAsked(goal, now), null, goal);
  assert.equal(dayAsked("rain tomorrow, Sunday 27 December", now)!.label, "Sunday 27 Dec.");
  assert.equal(dayAsked("rain the day after today", now)!.label, "Sunday 27 Dec.");
});
test("names are matched without their accents, and another district is said out loud", () => {
  const link = (district: string, name: string) =>
    `https://www.yr.no/en/forecast/daily-table/2-1/${["India", "Andhra Pradesh", district, name].map(encodeURIComponent).join("/")}`;
  const list = [link("Tirupati", "Gūdūr"), link("Kistna District", "Gudur")];
  assert.equal(choosePlace(list, "Gudur", { name: "Gudur", district: "Tirupati", state: "Andhra Pradesh" }), list[0]);
  assert.equal(
    choosePlace(list, "Gudur", { name: "Gudur", district: "Nellore", state: "Andhra Pradesh" }),
    null,
    "neither is in the district they named",
  );
  const page = text.replace(
    "Lucknow\nRegional capital, Lucknow District, Uttar Pradesh",
    "Gudur\nPopulated place, Kistna District, Andhra Pradesh",
  );
  assert.match(
    forecastAnswer("Will it rain tomorrow in Gudur?", page, now)!.answer,
    /in Gudur, Kistna district, Andhra Pradesh\./,
  );
});
