import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { type Benchmark, verifyBenchmarks } from "../src/operator/benchmarks.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import { gradeReply } from "../src/operator/market-grade.ts";
import { type Comparison, compareMarkets, marketAlert, reviewWords } from "../src/operator/markets.ts";
import type { TaskHooks } from "../src/operator/navigator.ts";
import { Keeper } from "../src/watch.ts";
import { isoDay } from "../src/when.ts";

const load: Comparison = {
  item: "Tomato",
  quantityKg: 500,
  markets: [
    { name: "Madanapalle", district: "Annamayya", state: "Andhra Pradesh", transport: 600, commissionPct: 0 },
    {
      name: "Chittoor",
      district: "Chittoor",
      state: "Andhra Pradesh",
      transport: 1400,
      commissionPct: 2,
      spoilagePct: 5,
    },
  ],
};
const grades = ["Hybrid · FAQ", "Local · A", "Local · FAQ"];
const hooks: TaskHooks = {
  signal: new AbortController().signal,
  emit: () => {},
  ask: async () => assert.fail("No arbitrary question"),
  confirm: async () => assert.fail("A grade does not authorize an action"),
};
const day = isoDay();
const previous = isoDay(Date.now() - 86_400_000);
const unit = "All rates in ₹/quintal (100 kg).";
function fixture(names = grades, date = day) {
  let opened = 0;
  const open = async () => {
    opened++;
    let url = "";
    return {
      async openUntil(address: string) {
        url = address;
        const name = address.endsWith("/chittoor") ? "Chittoor" : "Madanapalle";
        const row = (grade: string, at: string, price: number) =>
          ["Tomato", grade, "₹2,000", "₹5,000", "₹" + price, at].join("\t");
        return [
          name + " Mandi Bhav Today",
          unit,
          "Commodity\tVariety / Grade\tMin\tMax\tModal\tDate",
          ...names.map((grade, i) => row(grade, date, (name === "Chittoor" ? 3200 : 2700) + 100 * i)),
          row(name === "Chittoor" ? "First only" : "Second only", date, 4100),
          row("Older", previous, 4200),
        ].join("\n");
      },
      observe: async () => ({ url, title: "", screenshot: "" }),
      close: async () => {},
    } as unknown as OperatorBrowser;
  };
  return { open, opened: () => opened, deps: { navigator: { open } } };
}

test("only exact choices, local numerals and unique variety names select a listed grade", () => {
  for (const words of ["2", "the second one", "option number two", "రెండోది", "నంబర్ ౨", "दूसरी", "नंबर २", "Local A"])
    assert.deepEqual(gradeReply(words, grades), { grade: grades[1] }, words);
  assert.deepEqual(gradeReply("Hybrid", grades), { grade: grades[0] });
  for (const text of [
    "yes",
    "అవును",
    "हाँ",
    "Local",
    "4",
    "2.5",
    "2 kg",
    "call me in two minutes",
    "one or two",
    "Hybrid కాదు",
    "2 नहीं",
    "2?",
  ])
    assert.equal(gradeReply(text, grades), "unclear", text);
});

test("only grades shared on the newest common day are offered and a choice uses the same dated rows", async () => {
  const { deps, opened } = fixture();
  const preview = await compareMarkets(load, hooks, deps);
  assert.equal(preview.status, "failed");
  assert.deepEqual(preview.gradeChoices, grades);
  const confirmed = await compareMarkets(load, hooks, deps, new Date(), undefined, async (options) => {
    assert.deepEqual(options, grades);
    return options[1]!;
  });
  assert.equal(opened(), 4);
  assert.equal(confirmed.status, "done");
  assert.deepEqual(confirmed.book!.request, { ...load, grade: "Local · A" });
  assert.ok(confirmed.book!.offers.every((o) => o.date === day && o.grade === "Local · A"));
  const decline = await compareMarkets(load, hooks, deps, new Date(), undefined, async () => "Older");
  assert.equal(decline.marketIssue, "cancelled");
  const absent = await compareMarkets(load, hooks, deps, new Date(), "Unavailable", async () =>
    assert.fail("scheduled checks cannot change grade"),
  );
  assert.equal(absent.status, "failed");
  const duplicates = fixture(["Red", "Red"]);
  const blocked = await compareMarkets(load, hooks, duplicates.deps);
  assert.equal(blocked.status, "failed", "repeated current rows must not fall back to an older market day");
  assert.equal(blocked.book, undefined);
});

for (const [lang, answer, phrase] of [
  ["en", "option two", "Which is yours"],
  ["te", "రెండోది", "నంబరు చెప్పండి"],
  ["hi", "दूसरा", "नंबर बताइए"],
] as const)
  test(lang + " caller chooses a grade and edits costs without a second lookup or a callback", async (t) => {
    const keeper = new Keeper({ file: null });
    await keeper.loaded;
    const owner = { id: "grade-test", kind: "browser" as const };
    const service = fixture();
    const events: CallEvent[] = [];
    const call = new Call(languageById(lang), (e) => events.push(e), { open: service.open }, undefined, {
      silent: true,
      keeper,
      owner,
    });
    t.after(() => call.end("done", false));
    t.mock.method(globalThis, "fetch", async () => assert.fail("no paid or live request"));
    assert.ok(call.resumeComparison(load));
    await tick();
    const line = () => events.filter((e) => e.type === "operator").at(-1)!.text;
    assert.ok(line().includes(phrase));
    assert.ok(line().includes("2. Local A"));
    assert.equal(call.keypadPrompt(), undefined);
    assert.equal(call.recoverable(), undefined);
    const send = async (words: string) => {
      call.heard(words, false);
      await tick();
    };
    await send("Yes");
    assert.ok(call.waitingForCaller());
    assert.equal(
      events.some((e) => e.type === "proof"),
      false,
    );
    await send(answer);
    assert.equal(call.waitingForCaller(), false);
    assert.match(line(), /Local · A/);
    assert.deepEqual(call.recoverable(), { ...load, grade: "Local · A" });
    call.delivered();
    if (lang === "en") {
      await send("Change Chittoor transport to ₹1,000 and Chittoor commission to 1.5%.");
      call.delivered();
      assert.equal(call.recoverable()?.markets[1]?.transport, 1000);
      assert.equal(call.recoverable()?.markets[1]?.spoilagePct, 5);
      await send("Call me when the best net proceeds for this load exceed 15000 rupees.");
      assert.ok(call.waitingForCaller());
      assert.ok(call.keypadPrompt());
      assert.equal(keeper.of(owner).length, 0);
      await send("Yes");
      assert.equal(keeper.of(owner)[0]?.comparison?.grade, "Local · A");
    } else assert.equal(keeper.of(owner).length, 0);
    assert.equal(service.opened(), 2);
    assert.equal(call.meter.rupees, 0);
    assert.ok(!events.some((e) => e.type === "problem"));
  });

test("paging and declining a grade never saves a callback, even on hangup", async () => {
  const service = fixture(["Alpha", "Bravo", "Charlie", "Delta", "Echo"]);
  const events: CallEvent[] = [];
  const keeper = new Keeper({ file: null });
  await keeper.loaded;
  const owner = { id: "grades-cancel", kind: "browser" as const };
  const call = new Call(languageById("en"), (e) => events.push(e), { open: service.open }, undefined, {
    silent: true,
    keeper,
    owner,
  });
  assert.ok(call.resumeComparison(load));
  await tick();
  call.heard("more", false);
  await tick();
  assert.match(events.filter((e) => e.type === "operator").at(-1)!.text, /1. Echo/);
  call.heard("cancel", false);
  await tick();
  assert.equal(call.recoverable(), undefined);
  assert.equal(call.waitingForCaller(), false);
  assert.ok(!events.some((e) => e.type === "proof"));
  call.end("done");
  assert.equal(keeper.of(owner).length, 0);
});

const official: Benchmark = {
  source: "AGMARKNET",
  url: "https://data.gov.in/report",
  market: "Madanapalli",
  district: "Annamayya",
  state: "Andhra Pradesh",
  crop: "Tomato",
  grade: "Local A",
  date: day,
  modalRupeesPerQuintal: 2800,
};
test("independent review counts matched destinations once, identifies old data and blocks even a one-paisa conflict", async () => {
  const result = await compareMarkets(load, hooks, fixture().deps, new Date(), "Local A");
  const book = result.book!;
  const once = verifyBenchmarks(book, [official, { ...official, source: "eNAM", url: "https://enam.gov.in/report" }]);
  assert.equal(once.sources.length, 2);
  assert.equal(once.review?.matched, 1);
  assert.match(reviewWords(book, once.review, "en"), /1 of 2/);
  assert.match(reviewWords(book, verifyBenchmarks(book, []).review, "en"), /No matching government/);
  const old = verifyBenchmarks(book, [{ ...official, date: previous }]);
  assert.equal(old.review?.matched, 0);
  assert.ok(reviewWords(book, old.review, "en").includes(previous));
  const mismatch = verifyBenchmarks(book, [official, { ...official, modalRupeesPerQuintal: 2800.01 }]);
  assert.equal(mismatch.issue, "conflict");
  assert.deepEqual(mismatch.sources, []);
});

test("a plural caller crop cannot bypass a conflicting government row on a price alert", () => {
  const alert = {
    task: {
      goal: "Price of tomatoes in Madanapalle",
      search: "Madanapalle",
      state: "Andhra Pradesh",
      item: "Tomatoes",
      siteId: "mandis",
    },
    about: "Tomatoes over ₹20 per kg",
    condition: { test: "above", number: 20, per: "kg" },
  } as const;
  const quote = {
    status: "done" as const,
    answer: "",
    steps: 1,
    official: false,
    support: null,
    site: "Mandi Bhav India",
    url: "https://mandibhavindia.in/en/mandi/andhra-pradesh/annamayya/madanapalli",
    quotes: ["Madanapalli Mandi Bhav Today", "Tomato Local · A ₹2,000 ₹4,000 ₹2,800 " + day, unit],
  };
  assert.equal(marketAlert(alert, quote, new Date(), [official])?.met, true);
  assert.equal(marketAlert(alert, quote, new Date(), [{ ...official, modalRupeesPerQuintal: 2801 }])?.met, false);
});
