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

// Shortened NTES mobile tables. The first Start Date is a menu, the second
// identifies the run. The same movement appears in the header and the table.
const trunk = `NTES
Spot Your Train
Train Instances
Journey Station Basis
Train No./Name
12615 GRAND TRUNK EXP
Start Date :
29-Dec-2026
28-Dec-2026
27-Dec-2026
26-Dec-2026
Start Date : 27-Dec-2026   Current Position
Departed from NARKHER(NRKR) at 13:24 28-Dec (Delay: 00:50)
Last Updates On
28-Dec-2026 13:27  Refresh
54%
PURATCHI THALAIVAR DR. MGR CTL CHENNAI - NEW DELHI
Arrival
Station
Departure
12:33 28-Dec
13:22 28-Dec
49 Min
NARKHER
NRKR PF 1   Coach Position
1173 KMs   ⇓ Non-Stopping Stations
 Departed from NARKHER (NRKR) on 28-Dec-2026 13:24 (Delay 00:50)
Upcoming Station
DARIMETA (DDMT)
12:34 28-Dec
13:24 28-Dec
50 Min
12:49 28-Dec
13:38 28-Dec*
49 Min
PANDHURNA
PAR PF 3*   Coach Position
1192 KMs   ⇓ Non-Stopping Stations
12:50 28-Dec
13:39 28-Dec*
49 Min
14:08 28-Dec
14:56 28-Dec*
48 Min
BETUL
BZU PF 2*   Coach Position
1278 KMs   ⇓ Non-Stopping Stations
14:10 28-Dec
14:57 28-Dec*
47 Min
DSTN
DSTN`;

const telangana = `NTES
Spot Your Train
Train Instances
Journey Station Basis
Train No./Name
12723 TELANGANA SF EXP
Start Date :
29-Dec-2026
28-Dec-2026
27-Dec-2026
Start Date : 28-Dec-2026   Current Position
Departed from TADALI(TAE) at 13:22 28-Dec
Last Updates On
28-Dec-2026 13:24  Refresh
24%
HYDERABAD - NEW DELHI
Arrival
Station
Departure
12:15 28-Dec
13:07 28-Dec
52 Min
CHANDRAPUR
CD PF 2   Coach Position
395 KMs   ⇓ Non-Stopping Stations
12:17 28-Dec
13:10 28-Dec
53 Min
Updated on
28-Dec-2026 13:24
TADALI - TAE
410 KMs
 Departed from TADALI (TAE) on 28-Dec-2026 13:22
Upcoming Station
BHANDAK (BUX)
Non-Stopping
15:20 28-Dec
15:20 28-Dec*
On Time
NAGPUR JN
NGP PF 1*   Coach Position
590 KMs   ⇓ Non-Stopping Stations
15:25 28-Dec
15:25 28-Dec*
On Time
DSTN
DSTN`;

test("NTES mobile distinguishes the active run, repeated event, departure and destination arrival", async () => {
  const request = { ...train, train: "12615", originDay: "2026-12-27", station: "Betul", minutes: 47 };
  const lookup = async (text: string, minutes = 47) =>
    (
      await read({ ...request, minutes }, text, "en", statusUrl, inIndia("2026-12-28", "13:28")!, [
        "28-Dec-2026",
        "27-Dec-2026",
      ])
    ).result;
  const result = await lookup(trunk);
  assert.equal(result.state, "met");
  assert.match(result.detail, /50 minutes late at NARKHER/i);
  assert.match(result.detail, /Betul.*14:56.*48 minutes late/i);
  assert.deepEqual(await lookup(trunk, 48), waiting);
  for (const bad of [
    trunk.replace("Start Date : 27-Dec", "Start Date : 28-Dec"),
    trunk.replace("13:24 (Delay", "13:25 (Delay"),
    trunk.replace("(Delay 00:50)", "(Delay 00:49)"),
    trunk.replace("48 Min", "49 Min"),
    trunk.replace("14:56 28-Dec*", "14:56 28-Dec"),
  ])
    assert.notEqual((await lookup(bad)).state, "met", bad);
});

test("NTES non-stop position uses the last fresh measured departure and never assigns its delay to the pass-through", async () => {
  const request = { ...train, train: "12723", originDay: "2026-12-28", station: "Nagpur", minutes: 30 };
  const lookup = async (text: string, time: string) =>
    (await read(request, text, "en", statusUrl, inIndia("2026-12-28", time)!, ["28-Dec-2026", "27-Dec-2026"])).result;
  assert.deepEqual(await lookup(telangana, "13:27"), waiting);
  const late = telangana
    .replace("15:20 28-Dec*\nOn Time", "16:00 28-Dec*\n40 Min")
    .replace("15:25 28-Dec*\nOn Time", "16:05 28-Dec*\n40 Min");
  const result = await lookup(late, "13:24");
  assert.equal(result.state, "met");
  assert.match(result.detail, /53 minutes late at CHANDRAPUR/i);
  assert.match(result.detail, /Nagpur.*16:00.*40 minutes late/i);
  assert.notEqual((await lookup(late, "13:27")).state, "met");
  for (const bad of [
    late.replace("53 Min", "54 Min"),
    late.replace("13:10 28-Dec", "13:10 28-Dec*"),
    late.replace("13:10 28-Dec", "--"),
    late.replace("13:22 28-Dec", "13:21 28-Dec"),
    late.replace("TADALI(TAE)", "TADALI(XYZ)"),
    late.replace("40 Min", "41 Min"),
  ])
    assert.notEqual((await lookup(bad, "13:24")).state, "met", bad);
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

test("NTES waits for the requested tab and complete route before checking a destination", async () => {
  const request = { ...train, train: "12615", originDay: "2026-12-27", station: "Betul", minutes: 47 };
  const selected: number[] = [];
  let first = true;
  let reads = 0;
  const browser = {
    goto: async () => {},
    observe: async () => {
      if (first) {
        first = false;
        return { url: ntes, elements: [{ ref: 4, role: "textbox", label: "Train No./Name" }] };
      }
      return {
        url: statusUrl,
        text: trunk.replace("Start Date : 27-Dec", "Start Date : 28-Dec"),
        elements: [
          { ref: 19, role: "tab", label: "28-Dec-2026" },
          { ref: 20, role: "tab", label: "27-Dec-2026" },
        ],
      };
    },
    type: async () => {},
    click: async (ref: number) => selected.push(ref),
    visibleDocument: async () => ({
      url: statusUrl,
      text: ++reads === 1 ? trunk.slice(0, trunk.indexOf("DSTN")) : trunk,
    }),
    close: async () => {},
  } as unknown as OperatorBrowser;
  const result = await checkCondition(request, inIndia("2026-12-28", "13:28")!, "en", async () => browser);
  assert.equal(result.state, "met");
  assert.deepEqual(selected, [20]);
  assert.equal(reads, 2);
});
