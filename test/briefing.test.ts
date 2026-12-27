import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { Keeper, type Owner, type Watch } from "../src/watch.ts";
import { inIndia, isoDay } from "../src/when.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import { briefingTime, briefingTurn, briefWeather, morningReport } from "../src/operator/briefing.ts";
import { comparisonDraft } from "../src/operator/market-turn.ts";
import { compareMarkets, QUOTE_LIFE_MS } from "../src/operator/markets.ts";

const draft = "Compare net proceeds for 500 kg of Tomato at Madanapalle, Annamayya, Andhra Pradesh (₹600 per trip, 0% commission) and Chittoor, Chittoor, Andhra Pradesh (₹1400 per trip, 2% commission). Use comparable mandi prices.";
const comparison = comparisonDraft(draft)!;
const owner: Owner = { kind: "phone", id: "mock-handset" };
const briefing = { time: "08:00", grade: "Red", weather: true, pin: "012345" };
const request = { kind: "answer" as const, owner, language: "en", about: "Tomorrow", briefing, comparison };
const eve = inIndia("2026-12-26", "06:00")!;
const due = inIndia("2026-12-27", "08:00")!;
const command = "Morning brief tomorrow at 08:00 AM with weather and trucks 012345";
const yr = "https://www.yr.no/en/forecast/daily-table/2-1/India/Andhra%20Pradesh/Annamayya%20District/Madanapalle";
const forecast = { url: yr, quotes: ["Today 27 Dec.", "26°/11°", "Precipitation 1.8mm"], high: 26, low: 11, rain: 1.8 };
const hooks = { signal: new AbortController().signal, emit() {}, ask: async () => "", confirm: async () => false };

function prices(at: number, grade = "Red", day = isoDay(at)) {
  const open = async () => {
    let url = "";
    return {
      async openUntil(address: string) {
        url = address;
        const chittoor = url.endsWith("/chittoor");
        return [(chittoor ? "Chittoor" : "Madanapalle") + " Mandi Bhav Today", "Quoted in ₹/quintal (100 kg).",
          "Commodity\tVariety / Grade\tMin\tMax\tModal\tDate",
          ["Tomato", grade, "₹2,000", "₹4,000", chittoor ? "₹3,300" : "₹2,800", day].join("\t")].join("\n");
      },
      observe: async () => ({ url, title: "", screenshot: "" }), close: async () => {},
    } as unknown as OperatorBrowser;
  };
  return { open, read: () => compareMarkets(comparison, hooks, { navigator: { open } }, new Date(at)) };
}

test("a morning brief means tomorrow in India even if the requested hour has not passed today", () => {
  assert.equal(briefingTime(briefing, eve), due);
  assert.equal(briefingTime(briefing, eve + 17 * 3_600_000), due);
  for (const words of [command, "రేపు ఉదయం నివేదిక ౮ గంటలకు వాతావరణం లారీలు ౦౧౨౩౪౫", "कल सुबह की रिपोर्ट ८ बजे मौसम ट्रक ०१२३४५"]) {
    assert.deepEqual(briefingTurn(words), { time: "08:00", weather: true, pin: "012345" });
  }
  assert.deepEqual(briefingTurn("Morning briefing tomorrow at 11:59 AM."), { time: "11:59", weather: false });
  assert.deepEqual(briefingTurn("Morning brief tomorrow at 7 AM with trucks 012 345"), { time: "07:00", weather: false, pin: "012345" });
  assert.equal(briefingTurn("Cancel my morning brief"), "cancel");
  for (const words of ["Morning brief every day", "No morning brief", "Morning brief tomorrow at 6 AM", command + " please call daily", command + "7", command.replace("AM", "PM"), command.replace("00 AM", "65 AM")])
    assert.equal(briefingTurn(words), "help");
  for (const time of ["06:59", "12:00", "08:61", "8"]) assert.equal(briefingTime({ ...briefing, time }, eve), null);
  assert.equal(briefingTime({ ...briefing, pin: "12345" }, eve), null);
});

test("an owner confirms the readback after a verified comparison, independently of any negotiation", async t => {
  t.mock.method(globalThis, "fetch", async () => assert.fail("No external requests"));
  const keeper = new Keeper({ file: null });
  await keeper.loaded;
  const browser = { kind: "browser" as const, id: "mock-browser" };
  const events: CallEvent[] = [];
  const call = new Call(languageById("en"), e => events.push(e), { open: prices(Date.now()).open }, undefined, { silent: true, owner: browser, keeper });
  t.after(() => call.end("done", false));
  const send = async (words: string) => { call.delivered(); call.heard(words, false); await tick(); };
  const said = () => events.filter(e => e.type === "operator").at(-1)!.text;
  await send(command);
  assert.match(said(), /Compare this load/);
  await send(draft);
  await send("Farm plan now");
  assert.match(said(),/highest first.*Chittoor/);
  assert.equal(keeper.of(browser).length,0);
  await send("Compare pickup at ₹29 per kg with ₹0 deductions.");
  await send("Yes");
  await send("What if transport is 2000?");
  await send(command);
  assert.ok(call.waitingForCaller());
  assert.match(said(), /08:00.*500 kg.*Red.*Madanapalle.*Chittoor.*forecast.*0 1 2 3 4 5.*tab once/);
  await send("Yes but change the fare");
  assert.equal(keeper.of(browser).length, 0);
  await send(command);
  await send("Yes");
  assert.match(said(), /Saved for tomorrow/);
  const job = keeper.of(browser)[0]!;
  assert.deepEqual(job.briefing, briefing);
  assert.deepEqual(job.comparison, comparison);
  assert.equal(keeper.of(owner).length, 0);
  assert.equal(keeper.cancel(job.id, owner), false);
  assert.doesNotMatch(JSON.stringify(keeper.history(browser)), /012345/);
  await send("Cancel my morning brief");
  assert.equal(job.state, "cancelled");
});

test("one phone attempt covers net estimates, weather and open truck posts with no extra paid translation", async () => {
  let now = eve, checks = 0, forecastChecks = 0, posts = 0;
  const rings: Watch[] = [];
  const keeper = new Keeper({ file: null, now: () => now, afford: () => true,
    compare: async (load, _, __, when, grade) => {
      checks++;
      assert.deepEqual(load, comparison);
      assert.equal(when?.getTime(), due);
      assert.equal(grade, "Red");
      return prices(now).read();
    },
    weather: async (place, at) => { forecastChecks++; assert.equal(place.name, "Madanapalle"); assert.equal(at, due); return forecast; },
    trucks: (pin, at) => { posts++; assert.equal(pin, "012345"); assert.equal(at, due); return 2; },
    words: async () => assert.fail("Unexpected translation"),
    ring: async w => { rings.push(w); return true; },
  });
  await keeper.loaded;
  const job = keeper.add({ ...request, language: "te" })!;
  assert.equal(job.nextAt, due);
  assert.equal(keeper.add(request), null);
  assert.equal(keeper.add({ ...request, owner: { kind: "phone", id: "unknown" } }), null);
  assert.equal(keeper.add({ ...request, owner: { kind: "phone", id: "other", taskKey: "private", accessUntil: due + 1 } }), null);
  const advance = async (at: number) => { now = at; await keeper.tick(); await keeper.settled(); };
  await advance(due - 1);
  assert.equal(checks, 0);
  await advance(due);
  assert.deepEqual([checks, forecastChecks, posts, rings.length], [1, 1, 1, 1]);
  assert.match(job.news!.english, /Chittoor ₹14770, Madanapalle ₹13400.*11 to 26.*1.8 mm.*open: 2.*Nothing booked/);
  assert.match(job.news!.spoken, /కిలో|అంచనాలు/);
  assert.match(job.news!.spoken, /లారీ ప్రకటనలు 2/);
  assert.ok(job.proof?.sources?.some(s => s.url === yr));
  assert.equal(keeper.pickUp(job.id, { kind: "browser", id: owner.id }), null);
  keeper.ringNow(owner);
  await advance(due + 120_000);
  assert.equal(rings.length, 1);
  await advance(due + QUOTE_LIFE_MS);
  assert.equal(job.state, "ended");
  assert.equal(rings.length, 1);
});

test("the report rejects other grades, other costs, yesterday and old quotes while keeping today's forecast", async () => {
  const changed = await prices(due).read();
  changed.book = structuredClone(changed.book)!;
  changed.book.request.quantityKg++;
  for (const result of [changed, await prices(due, "Yellow").read(), await prices(due, "Red", "2026-12-26").read(), await prices(due - QUOTE_LIFE_MS - 1).read()]) {
    const report = morningReport(comparison, briefing, result, forecast, null, due);
    assert.doesNotMatch(report.en, /₹/);
    assert.match(report.en, /No market ranking.*11 to 26.*Truck bulletin unavailable/);
    assert.equal(report.proof?.url, yr);
  }
});

test("a failed weather check cannot erase prices, a stopped task cannot ring and an exhausted budget cannot run checks", async () => {
  for (const mode of ["cancel", "failure", "budget", "expired"]) {
    let now = eve, rings = 0, checks = 0;
    const keeper = new Keeper({ file: null, now: () => now, afford: () => mode !== "budget",
      compare: async () => { checks++; return prices(due).read(); },
      weather: async () => { if (mode === "cancel") keeper.cancel(job.id, owner); throw Error("Fault"); },
      trucks: () => { throw Error("Fault"); },
      ring: async () => { rings++; return false; },
    });
    await keeper.loaded;
    const job = keeper.add(request)!;
    now = mode === "expired" ? due + QUOTE_LIFE_MS : due;
    await keeper.tick(); await keeper.settled();
    assert.equal(checks, mode === "budget" || mode === "expired" ? 0 : 1);
    assert.equal(rings, mode === "failure" ? 1 : 0);
    if (mode === "failure") {
      assert.equal(job.state, "ended");
      assert.match(job.news!.english, /14770.*couldn't check.*unavailable/);
    }
  }
});

test("read only today's forecast on the selected page and always close it", async () => {
  const text = ["Madanapalle", "Town, Annamayya District, Andhra Pradesh (India), elevation 127 m",
    "Today 27 Dec.", "Maximum minimum temperature:", "26°/11°", "Precipitation", "1.8mm",
    "Monday 28 Dec.", "Maximum minimum temperature:", "33°/14°", "Precipitation", "9mm", "Updated 08:00."].join("\n");
  let closes = 0;
  const read = (url: string, body: string) => briefWeather(comparison.markets[0]!, due, hooks.signal, async () => ({
    url: yr, note: "", browser: { visibleDocument: async () => ({ url, text: body }), close: async () => { closes++; } } as unknown as OperatorBrowser,
  }));
  const found = await read(yr, text);
  assert.equal(found?.rain, 1.8);
  assert.equal(found?.low, 11);
  assert.equal(found?.high, 26);
  assert.equal(await read(yr + "/other", text), null);
  assert.equal(await read(yr, text.replace("1.8mm", "—")), null);
  assert.equal(await read(yr, text.replace("Today 27", "Today 26")), null);
  assert.equal(closes, 4);
});
