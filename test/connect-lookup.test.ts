import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCondition } from "../src/connect-lookup.ts";
import type { Condition, Lang } from "../src/connect-voice.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import { inIndia } from "../src/when.ts";

const rain = { kind: "rain", place: "Guntur", day: "2026-12-27" } as const;
const yr = "https://www.yr.no/en/forecast/daily-table/16.310,80.440";
const weather = [
  "Weather forecast for the next 9 days",
  "Today 26 Dec.",
  "Maximum minimum temperature:",
  "24°/21°",
  "Precipitation",
  "0mm",
  "Sunday 27 Dec.",
  "Maximum minimum temperature:",
  "26°/22°",
  "Precipitation",
  "1.8mm",
  "Monday 28 Dec.",
  "Maximum minimum temperature:",
  "29°/24°",
  "Precipitation",
  "9mm",
  "Updated 11:30.",
].join("\n");

const train = { kind: "train", train: "12533", originDay: "2026-12-24", station: "CSMT", minutes: 9 } as const;
const ntes = "https://enquiry.indianrail.gov.in/mntes/";
const statusUrl = ntes + "tr?opt=TrainRunning&subOpt=FindRunningInstance";
const station = "21:20 25-Dec 21:30 25-Dec* 00:10 C SHIVAJI MAH T CSMT PF 11*";
const status = [
  "NTES",
  "Train No. 12533",
  "Start Date : 24-Dec-2026",
  "Departed from NASIK ROAD(NK) at 17:33 25-Dec (Delay: 00:10)",
  station,
].join("\n");

async function read(
  condition: Condition,
  text: string,
  language: Lang = "en",
  url = condition.kind === "rain" ? yr : statusUrl,
  now = condition.kind === "rain" ? inIndia("2026-12-26", "12:00")! : inIndia("2026-12-25", "17:40")!,
  dates = ["23-Dec-2026", "24-Dec-2026"],
) {
  const actions: string[] = [];
  let initial = true;
  const browser = {
    openUntil: async (url: string) => actions.push(url),
    goto: async (url: string) => actions.push(url),
    observe: async () => {
      if (initial) {
        initial = false;
        return { url: ntes, elements: [{ ref: 17, role: "textbox", label: "Train No./Name" }] };
      }
      return { url: ntes, elements: dates.map((label, i) => ({ ref: i + 1, role: "link", label })) };
    },
    type: async (ref: number, number: string, submit: boolean) => actions.push([ref, number, submit].join(":")),
    click: async (ref: number) => actions.push("click " + ref),
    visibleDocument: async () => ({ url, text }),
    close: async () => actions.push("close"),
  } as unknown as OperatorBrowser;
  const result = await checkCondition(condition, now, language, async () => browser);
  if (actions.length) assert.equal(actions.at(-1), "close");
  return { result, actions };
}
const absent = { state: "unavailable", detail: "" };
const waiting = { state: "waiting", detail: "" };

test("Yr is pinned to the caller's town and single IST date, with explicit precipitation", async () => {
  const { result, actions } = await read(rain, weather);
  assert.deepEqual(actions, [yr, "close"]);
  assert.equal(result.state, "met");
  assert.match(result.detail, /1\.8 mm of rain in Guntur on 27 Dec/);
  assert.deepEqual((await read({ ...rain, day: "2026-12-26" }, weather)).result, waiting);
  assert.match((await read({ ...rain, place: "గుంటూరు" }, weather, "te")).result.detail, /1\.8 మిల్లీమీటర్ల వర్షం/);
  assert.match((await read({ ...rain, place: "गुंटूर" }, weather, "hi")).result.detail, /1\.8 मिलीमीटर बारिश/);
});

test("missing, stale, conflicting and mismatched forecasts never release a message", async () => {
  for (const invalid of [
    weather.replace("11:30", "05:59"),
    weather.replace("11:30", "12:01"),
    weather.replace("Updated 11:30.", ""),
    weather.replace("Today 26", "Today 25"),
    "Delhi\nCity, Delhi (India), elevation 127 m\n" + weather,
    "Guntur\nTown, Another state (Canada), elevation 127 m\n" + weather,
    weather.replace("Sunday 27", "Saturday 27"),
    weather.replace("1.8mm", "—"),
    weather.replace("Precipitation\n1.8mm", ""),
    weather.replace("1.8mm", "4000mm"),
    weather.replace("26°/22°", "22°/26°"),
    weather.replace("1.8mm", "1.8mm\nPrecipitation\n0mm"),
    weather.replace("Monday 28", "Sunday 27"),
  ])
    assert.deepEqual((await read(rain, invalid)).result, absent, invalid);
  assert.deepEqual((await read(rain, weather, "en", yr.replace("16.310", "16.320"))).result, absent);
  for (const invalid of [
    { ...rain, place: "Rampur" },
    { ...rain, place: "Guntur1234" },
    { ...rain, place: "Guntur or Delhi" },
    { ...rain, day: "2026-12-25" },
    { ...rain, day: "2026-02-29" },
  ]) {
    assert.deepEqual(await read(invalid, weather), { result: absent, actions: [] });
  }
});

test("NTES checks the requested run and requires both measured and destination delays", async () => {
  const { result, actions } = await read(train, status);
  assert.deepEqual(actions, [ntes, "17:12533:true", "click 2", "close"]);
  assert.equal(result.state, "met");
  assert.match(result.detail, /12533 was 10 minutes late at NASIK ROAD/);
  assert.match(result.detail, /CSMT is 25 Dec 21:30 IST/);
  assert.deepEqual((await read({ ...train, minutes: 10 }, status)).result, waiting);
  assert.deepEqual((await read(train, status.replace("Delay: 00:10", "On Time"))).result, waiting);
  assert.match((await read(train, status, "te")).result.detail, /10 నిమిషాలు.*21:30/);
  assert.match((await read(train, status, "hi")).result.detail, /10 मिनट.*21:30/);
  const recovered = status.replace("21:30 25-Dec* 00:10", "21:20 25-Dec* On Time");
  assert.deepEqual((await read(train, recovered)).result, waiting);
  const bza = status
    .replace("C SHIVAJI MAH T CSMT", "VIJAYAWADA JN BZA")
    .replace("21:30 25-Dec* 00:10", "21:45 25-Dec* 00:25");
  assert.match((await read({ ...train, station: "Vijayawada" }, bza)).result.detail, /Vijayawada is 25 Dec 21:45/);
  assert.deepEqual((await read({ ...train, station: "Vijayawada", minutes: 15 }, bza)).result, waiting);
});

test("native-script station names and exact station codes use the same evidence", async () => {
  const bza = status.replace("C SHIVAJI MAH T CSMT", "VIJAYAWADA JN BZA");
  for (const name of ["విజయవాడ జంక్షన్", "विजयवाड़ा जंक्शन", "విజయవాడ రైల్వే స్టేషన్", "BZA"]) {
    assert.equal((await read({ ...train, station: name }, bza)).result.state, "met", name);
  }
  const sc = status.replace("C SHIVAJI MAH T CSMT", "SECUNDERABAD JN SC");
  for (const name of ["సికింద్రాబాద్", "सिकंदराबाद"]) {
    assert.match((await read({ ...train, station: name }, sc)).result.detail, /Secunderabad/);
  }
  assert.equal((await read({ ...train, station: "Mumbai CSMT" }, status)).result.state, "met");
  assert.deepEqual((await read({ ...train, station: "Hyderabad" }, sc)).result, absent);
  assert.deepEqual(
    (
      await read(
        { ...train, station: "విజయవాడ" },
        bza + "\n" + station.replace("C SHIVAJI MAH T CSMT", "VIJAYAWADA EAST VJE"),
      )
    ).result,
    absent,
  );
});

test("NTES rejects wrong, ambiguous, stale, unlabelled and impossible evidence", async () => {
  for (const bad of [
    status.replace("12533", "12534"),
    status.replace("Train No.", "Reference No."),
    status.replace("C SHIVAJI MAH T", "VIJAYAWADA JN"),
    status.replace("Departed from", "Not departed from"),
    status + "\nTrain 12534",
    status.replace("24-Dec-2026", "25-Dec-2026"),
    status + "\nStart Date : 24-Dec-2026",
    status.replace("17:33", "17:24"),
    status.replace("17:33", "17:41"),
    status.replace("17:33", "24:10"),
    status.replace("Delay: ", "Expected delay: "),
    status.replace("Departed from", "Expected departure from"),
    status.replace("00:10", "24:01"),
    status.replace("CSMT", "LTT"),
    status.replace("21:30 25-Dec*", "21:30 25-Dec"),
    status.replace("21:30 25-Dec*", "21:30 24-Dec*"),
    status.replace("* 00:10", "* 00:40"),
    status.replace("21:20", "16:00").replace("21:30", "16:10"),
    status + "\n" + station,
    status + "\nCancelled",
    status + "\nDeparted from X(Y) at 17:34 25-Dec (Delay: 00:20)",
  ])
    assert.deepEqual((await read(train, bad)).result, absent, bad);
  assert.deepEqual((await read(train, status, "en", statusUrl.replace(".gov.in", ".gov.in.invalid"))).result, absent);
  assert.deepEqual(
    (await read(train, status, "en", statusUrl, undefined, ["24-Dec-2026", "24-Dec-2026"])).result,
    absent,
  );
  for (const invalid of [
    { ...train, train: "Pushpak" },
    { ...train, station: "" },
    { ...train, originDay: "2026-12-26" },
    { ...train, minutes: 0 },
  ]) {
    assert.deepEqual(await read(invalid, status), { result: absent, actions: [] });
  }
});

test("an overnight run can cross New Year and a disconnected reader cannot fire", async () => {
  const at = inIndia("2027-01-01", "00:01")!;
  const overnight = status
    .replace("24-Dec-2026", "31-Dec-2026")
    .replace("17:33 25-Dec", "23:54 31-Dec")
    .replace("21:20 25-Dec", "00:30 01-Jan")
    .replace("21:30 25-Dec", "00:40 01-Jan");
  assert.equal(
    (await read({ ...train, originDay: "2026-12-31" }, overnight, "en", statusUrl, at, ["31-Dec-2026"])).result.state,
    "met",
  );
  assert.deepEqual((await read({ ...train, originDay: undefined }, overnight, "en", statusUrl, at)).result, absent);
  for (const request of [train, rain])
    assert.deepEqual(
      await checkCondition(request, inIndia("2026-12-26", "10:00")!, "en", async () => {
        throw Error("offline");
      }),
      absent,
    );
});
