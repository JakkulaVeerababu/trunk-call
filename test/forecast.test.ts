import assert from "node:assert/strict";
import { test } from "node:test";
import { choosePlace, dayAsked, forecastAnswer } from "../src/operator/forecast.ts";

const now = new Date("2026-12-26T08:00:00+05:30");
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
