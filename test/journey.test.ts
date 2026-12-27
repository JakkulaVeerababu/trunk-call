import assert from "node:assert/strict";
import { test } from "node:test";
import { answerDeps, answerTask, prepare } from "../src/operator/answer.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import type { Judge } from "../src/operator/gate.ts";
import { centreOf, hospitalPage } from "../src/operator/hospitals.ts";
import { delayAlert, departureProblem, departureReminder, timetableAnswer } from "../src/operator/journey.ts";
import { runTask, type TaskEvent } from "../src/operator/navigator.ts";
import { Routes, routeKey } from "../src/operator/routes.ts";
import { stopsOf } from "../src/operator/trains.ts";
import type { ChatReply } from "../src/sarvam/chat.ts";
import { inIndia } from "../src/when.ts";

const train = { train: "Charminar Express", from: "Hyderabad", to: "Tambaram" };
const url = "https://etrain.info/train/Charminar-Exp-12760/schedule";
const task = {
  train,
  siteId: "etrain",
  goal: "When does the Charminar Express leave Hyderabad?",
  start: url,
  hint: "Route checked.",
};
const quotes = [
  "CHARMINAR EXP (12760) HYDERABAD DECAN to TAMBARAM",
  "Running Days: Daily",
  "1 HYB HYDERABAD DECAN 0 kms Platform: 5 A D Source (Day 1) 18:00 (Day 1)",
  "2 SC SECUNDERABAD 10 kms Platform: 2 A 18:20 (Day 1) D 18:25 (Day 1)",
  "3 TBM TAMBARAM 810 kms Platform: 4 A D 07:10 (Day 2) Destination (Day 2)",
];
const page = quotes.join("\n");
const evidence = { answer: "The Charminar Express (12760) leaves Hyderabad at 18:00 daily.", quotes };
const live = { train: "12760", from: "", to: "" };
const date = "2026-12-26";
const now = inIndia(date, "06:00")!;

test("a timetable can answer directly with evidence for the exact boarding row", () => {
  const answer = timetableAnswer(train, page, url);
  assert.ok(answer);
  assert.equal(answer.answer, "Charminar Express, train 12760, leaves Hyderabad Decan at 18:00. It runs daily.");
  assert.match(
    timetableAnswer(train, page.replace("Running Days: Daily", "Running Days: Mon, Wed, Fri"), url)!.answer,
    /It runs on Monday, Wednesday, Friday\.$/,
  );
  assert.ok(answer.quotes.every((q) => page.includes(q)));
  assert.equal(departureProblem(train, answer, page), null);
  assert.equal(timetableAnswer(train, page, url.replace("12760", "12759")), null);
  assert.equal(timetableAnswer(train, page, url.replace("schedule", "running")), null);
  assert.equal(timetableAnswer({ ...train, train: "Godavari" }, page, url), null);
  assert.equal(timetableAnswer({ ...train, from: "Secunderabad", to: "Hyderabad" }, page, url), null);
  assert.equal(timetableAnswer({ ...train, from: "Tambaram", to: "" }, page, url), null);
  assert.equal(timetableAnswer({ ...train, from: "Secunderabad" }, page, url)?.answer.includes("18:25"), true);
  assert.deepEqual(stopsOf("<SELECT NAME='src'><OPTION>From</OPTION><OPTION>To</OPTION></SELECT>"), ["From", "To"]);
});

test("live timetable layout keeps the second time from stacked arrival and departure cells", () => {
  const source = [
    "Recent Search History",
    "CHARMINAR EXP (12760)",
    "Running Days: Daily",
    "Train Timings",
    "Scheduled",
    "1\nHYB\nHYDERABAD DECAN\n0 kmsPlatform: 5\nA\nD\nSource (Day 1)\n18:00 (Day 1)",
    "2\nSC\nSECUNDERABAD JN\n10 kmsPlatform: 1\nA\nD\n18:20 (Day 1)\n18:25 (Day 1)",
    "8\nBZA\nVIJAYAWADA JN\n359 kmsPlatform: 5\nA\nD\n00:00 (Day 2)\n00:10 (Day 2)",
    "19\nTBM\nTAMBARAM\n818 kmsPlatform:\nA\nD\n08:00 (Day 2)\nDestination (Day 2)",
  ].join("\n");
  for (const [from, time] of [
    ["Hyderabad", "18:00"],
    ["Secunderabad", "18:25"],
    ["Vijayawada", "00:10"],
  ] as const) {
    const wanted = { ...train, from };
    const answer = timetableAnswer(wanted, source, url);
    assert.ok(answer);
    assert.equal(answer.quotes[0], "CHARMINAR EXP (12760)");
    assert.ok(answer.answer.includes(time));
    assert.ok(answer.quotes.every((q) => source.replace(/\s+/g, " ").includes(q)));
    assert.equal(departureProblem(wanted, answer, source), null);
    assert.equal(
      departureReminder(wanted, answer, "2026-12-27", 45, now)?.at,
      inIndia("2026-12-27", time)! - 45 * 60_000,
    );
  }
  assert.equal(timetableAnswer({ ...train, from: "Tambaram", to: "" }, source, url), null);
  assert.equal(timetableAnswer({ ...train, from: "Secunderabad" }, source.replace("18:25 (Day 1)", ""), url), null);
});

test("a city with two stations uses the first one, and only that station's own row proves the time", () => {
  const link = "https://etrain.info/train/Lalbagh-Exp-12608/schedule";
  const source = [
    "LALBAGH EXP (12608)",
    "KSR BENGALURU to MGR CHENNAI CTL",
    "Running Days: Daily",
    "1 SBC KSR BENGALURU 0 kms Platform: 8 A D Source (Day 1) 06:20 (Day 1)",
    "2 BNC BENGALURU CANT 5 kms Platform: 1 A 06:28 (Day 1) D 06:30 (Day 1)",
    "3 MAS MGR CHENNAI CTL 362 kms Platform: 6 A D 12:15 (Day 1) Destination (Day 1)",
  ].join("\n");
  const wanted = { train: "Lalbagh Express", from: "Bengaluru", to: "Chennai" };
  const answer = timetableAnswer(wanted, source, link);
  assert.match(answer?.answer ?? "", /06:20/);
  assert.equal(departureProblem(wanted, answer!, source), null);
  const swapped = { ...answer!, answer: answer!.answer.replace("06:20", "06:30") };
  assert.ok(departureProblem(wanted, swapped, source), "the other station's time never fits this row");
});

test("a train that ends in the caller's city is not the one that leaves it", () => {
  const link = "https://etrain.info/train/Udyan-Exp-11301/schedule";
  const source = [
    "UDYAN EXP (11301)",
    "C SHIVAJI TERM MUMBAI to KSR BENGALURU",
    "Running Days: Daily",
    "1 CSMT C SHIVAJI TERM MUMBAI 0 kms Platform: 8 A D Source (Day 1) 08:10 (Day 1)",
    "2 BNC BENGALURU CANT 1149 kms Platform: 1 A 07:58 (Day 2) D 08:00 (Day 2)",
    "3 SBC KSR BENGALURU 1154 kms Platform: 6 A D 08:35 (Day 2) Destination (Day 2)",
  ].join("\n");
  const wanted = { train: "Udyan Express", from: "Bengaluru", to: "" };
  assert.equal(timetableAnswer(wanted, source, link), null);
  const claim = {
    answer: "The Udyan Express (11301) leaves Bengaluru Cantonment at 08:00 daily.",
    quotes: source.split("\n"),
  };
  assert.match(departureProblem(wanted, claim, source) ?? "", /ends in that city/);
});

test("a train name spelled another way on the timetable is still the same train", () => {
  const spelled = (name: string) => page.replace("CHARMINAR EXP (12760)", name + " (12760)");
  assert.ok(timetableAnswer({ ...train, train: "Gautami Express" }, spelled("GOUTAMI EXP"), url));
  assert.ok(timetableAnswer({ ...train, train: "Ajmer Shatabdi" }, spelled("AJMER SHTBDI"), url));
  assert.equal(
    timetableAnswer({ ...train, train: "Ajanta Express" }, spelled("JANTA EXP"), url),
    null,
    "one letter less, another train",
  );
  for (const other of ["Godavari Express", "Falaknuma Express", "Charminar Mail"])
    assert.equal(timetableAnswer({ ...train, train: other }, page, url), null, other);
});

test("rejects a time from a different station even when all words are on the page", () => {
  assert.equal(departureProblem(train, evidence, page), null);
  const substituted = {
    answer: evidence.answer.replace("18:00", "18:25"),
    quotes: quotes.map((q) => q.replace("18:00", "18:25")),
  };
  assert.ok(departureProblem(train, substituted, page));
  assert.ok(departureProblem(train, { ...evidence, answer: evidence.answer.replace("18:00", "18:20") }));
  assert.ok(departureProblem(train, { ...evidence, answer: evidence.answer.replace("12760", "12759") }));
});

test("refuses the reverse train and live last-stop time from the evaluation regressions", () => {
  const pune = { train: "Deccan Queen", from: "Pune", to: "" };
  assert.ok(
    departureProblem(pune, {
      answer: "Deccan Queen (12123) departs from Mumbai CSMT for Pune Junction at 17:10, arriving Pune at 20:25.",
      quotes: [
        "DECCAN QUEEN (12123) MUMBAI to PUNE JN",
        "CSMT MUMBAI 0 kms",
        "D 17:10 (Day 1)",
        "PUNE PUNE JN 192 kms",
        "A 20:25 (Day 1) Destination (Day 1)",
      ],
    }),
  );
  const lucknow = { train: "Pushpak Express", from: "Lucknow", to: "" };
  const e = {
    answer: "Pushpak Express 12533 leaves Gomti Nagar at 20:45 daily.",
    quotes: ["PUSHPAK EXP (12533)", "GOMTI NAGAR 0 kms", "D Source (Day 1) 20:45 (Day 1)", "Running Days: Daily"],
  };
  assert.equal(departureProblem(lucknow, e), null);
  assert.ok(
    departureProblem(lucknow, {
      ...e,
      quotes: ["PUSHPAK EXP (12533)", "Start Date: 24-Dec-2026", "Departed from Nasik Road at 17:33"],
    }),
  );
});

test("scheduled reminders use the boarding date in IST and can ring on the previous calendar day", () => {
  const e = {
    answer: evidence.answer.replace("18:00", "00:35"),
    quotes: quotes.map((q) => q.replace("18:00", "00:35")),
  };
  const r = departureReminder(train, e, "2026-12-27", 90, now);
  assert.equal(r?.at, inIndia(date, "23:05"));
  assert.equal(r?.departureAt, inIndia("2026-12-27", "00:35"));
  for (const bad of [0, -1, 5.1, 1441]) assert.equal(departureReminder(train, e, "2026-12-27", bad, now), null);
  assert.equal(departureReminder(train, e, date, 30, now), null);
  assert.equal(departureReminder(train, e, "2026-02-29", 30, now), null);
  assert.equal(
    departureReminder(train, { ...e, quotes: e.quotes.filter((q) => !q.startsWith("Running Days")) }, date, 30, 0),
    null,
  );
});

test("weekly overnight services check the weekday at origin, not the day of boarding", () => {
  const wanted = { ...train, from: "Secunderabad" };
  const e = {
    answer: "Train 12760 departs Secunderabad at 00:25.",
    quotes: [
      "CHARMINAR EXP (12760)",
      "Running Days: Mon, Wed, Fri",
      "SC SECUNDERABAD 10 kms A 00:20 (Day 2) D 00:25 (Day 2)",
      quotes[4]!,
    ],
  };
  assert.equal(departureReminder(wanted, e, date, 60, 0)?.at, inIndia("2026-12-25", "23:25"));
  assert.equal(departureReminder(wanted, e, "2026-12-27", 60, 0), null);
});

test("live alerts compare only a single labelled delay for the correct train and origin date", () => {
  const e = {
    answer: "Train 12760 is 40 minutes late.",
    quotes: ["Train No. 12760", "Start Date : 26-Dec-2026", "Departed at 17:33 (Delay: 00:40)"],
  };
  assert.ok(delayAlert(live, e, 30, date).met);
  assert.equal(delayAlert(live, e, 40, date).met, false);
  assert.equal(delayAlert(live, e, 30, "2026-12-27").met, false);
  assert.equal(delayAlert({ ...live, train: "12759" }, e, 10, date).met, false);
  assert.equal(delayAlert(live, { ...e, answer: "12760 is delayed by 50 minutes." }, 30, date).met, false);
  for (const statement of [
    "Departs at 00:40",
    "Delay: 00:40 and Delay: 00:12",
    "Delay: 00:40. Cancelled",
    "Expected delay: 40 min",
    "On time",
  ]) {
    assert.equal(
      delayAlert(live, { ...e, quotes: [...e.quotes.slice(0, 2), statement] }, 10, date).met,
      false,
      statement,
    );
  }
});

test("travel planning never shares a route cache across directions or start dates", async () => {
  assert.equal(routeKey(task), null);
  const fresh = await prepare(
    { ...task, siteId: "web", train: live, start: undefined, goal: "Live running status for 12760" },
    answerDeps({
      findTimetable: async () => assert.fail("should never use a schedule"),
      findPages: async () => assert.fail("no broad search"),
      routes: new Routes(null),
    }),
  );
  assert.equal(fresh.siteId, "trains");
  assert.equal(fresh.search, "12760");
});

const hooks = (events: TaskEvent[], signal = new AbortController().signal) => ({
  emit: (event: TaskEvent) => {
    events.push(event);
  },
  ask: async () => "",
  confirm: async () => false,
  signal,
});
const judge = (async () => ({ supported: 0.98, planted: 0 })) as Judge;
const fixture = (close = () => {}) =>
  ({
    goto: async () => {},
    fullText: async () => page,
    close: async () => close(),
    observe: async () => ({ title: "Schedule", text: page, url, elements: [], screenshot: "" }),
  }) as unknown as OperatorBrowser;

test("fast path still runs the source checks, skips vision and closes the page", async () => {
  let closed = false;
  let judged = false;
  const result = await runTask(task, hooks([]), {
    open: async () =>
      fixture(() => {
        closed = true;
      }),
    think: async () => assert.fail("this route should not need a model to find its departure"),
    judge: (async () => {
      judged = true;
      return { supported: 1, planted: 0 };
    }) as Judge,
  });
  assert.equal(result.status, "done");
  assert.ok(judged && closed);
});

test("an ordinary navigation answer must pass the same train checks after route fallback", async () => {
  const events: TaskEvent[] = [];
  let attempt = 0;
  const result = await runTask({ ...task, hint: undefined }, hooks(events), {
    open: async () => fixture(),
    judge,
    think: async (): Promise<ChatReply> => ({
      text: "",
      calls: [
        {
          id: "1",
          name: "finish",
          args: { ...evidence, answer: attempt++ ? evidence.answer : evidence.answer.replace("18:00", "18:25") },
        },
      ],
      raw: { role: "assistant", content: null },
    }),
  });
  assert.equal(result.status, "done");
  assert.equal(attempt, 2);
  assert.ok(events.some((e) => e.type === "rejected"));
});

test("hanging up while a timetable is loading cancels preparation before a browser can open", async () => {
  const abort = new AbortController();
  let propagated = false;
  const result = answerTask(task, hooks([], abort.signal), {
    findTimetable: async (_wanted, _loader, signal) => {
      signal?.addEventListener(
        "abort",
        () => {
          propagated = true;
        },
        { once: true },
      );
      return new Promise<null>(() => {});
    },
    routes: new Routes(null),
    navigator: { open: async () => assert.fail("opened after caller hung up") },
  });
  abort.abort();
  await assert.rejects(result, { name: "AbortError" });
  assert.ok(propagated);
});

test("a stalled model stops at the lookup deadline and releases the browser", async () => {
  let closed = false;
  const result = await runTask({ ...task, timeoutMs: 25, hint: undefined }, hooks([]), {
    open: async () =>
      fixture(() => {
        closed = true;
      }),
    judge,
    think: () => new Promise<ChatReply>((_, reject) => setTimeout(reject, 500, Error("slow"))),
  });
  assert.equal(result.status, "failed");
  assert.ok(closed);
});

test("a hospital is ranked from the town, not the first result, and wrong districts are excluded", async () => {
  const spot = (name: string, lat: number, id: number, district = "Patiala") => ({
    name,
    lat: String(lat),
    lon: "76.20",
    osm_type: "node",
    osm_id: id,
    display_name: name,
    type: "hospital",
    address: { state: "Punjab", state_district: district },
  });
  const town = { name: "Samana", district: "Patiala", state: "Punjab" };
  const best = await hospitalPage(town, "government hospital near Samana", async (q) =>
    q.featureType
      ? [spot("Samana", 30.15, 5)]
      : [
          spot("Government Hospital", 31, 1),
          spot("District Hospital", 30.16, 2, "Another"),
          spot("Civil Hospital", 30.17, 3),
        ],
  );
  assert.match(best?.url ?? "", /osmid=3$/);
  const none = await hospitalPage(town, "hospital near Samana", async (q) =>
    q.featureType ? [] : [spot("Random Hospital", 30.15, 6)],
  );
  assert.equal(none, null);
});
test("a town whose district was renamed is still found, unless two towns in the state share its name", async () => {
  const spot = (name: string, lat: number, id: number) => ({
    name,
    lat: String(lat),
    lon: "81.7",
    osm_type: "node",
    osm_id: id,
    display_name: name,
    type: "hospital",
    address: { state: "Andhra Pradesh", state_district: "East Godavari" },
  });
  const town = { name: "Kovvur", district: "West Godavari", state: "Andhra Pradesh" };
  const find = (towns: object[]) =>
    hospitalPage(
      town,
      "government hospital near Kovvur",
      async (q) => (q.featureType ? towns : [spot("Government Hospital", 17.02, 7)]) as never,
    );
  assert.match((await find([spot("Kovvur", 17.01, 5)]))?.url ?? "", /osmid=7$/);
  assert.equal(
    await centreOf(town, async () => [spot("Kovvur", 17.01, 5)] as never),
    null,
    "a forecast needs the right district",
  );
  assert.equal(await find([spot("Kovvur", 17.01, 5), spot("Kovvur", 14.5, 6)]), null);
});
