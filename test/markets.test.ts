import assert from "node:assert/strict";
import { test } from "node:test";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import type { Judge } from "../src/operator/gate.ts";
import { mandiRow, priceColumnProblem } from "../src/operator/market-data.ts";
import {
  type Comparison,
  compareMarkets,
  localQuote,
  marketAlert,
  proceeds,
  validComparison,
} from "../src/operator/markets.ts";
import type { TaskEvent, TaskHooks, TaskResult } from "../src/operator/navigator.ts";
import { isCrop, newestAge, startsWithCrop } from "../src/operator/prices.ts";
import { checkProof } from "../src/operator/proof.ts";
import { misspoken } from "../src/operator/spoken.ts";
import type { Watch } from "../src/watch.ts";

const now = new Date("2026-12-25T06:00:00Z");
const alwaysYes = (async () => ({ supported: 1, planted: 0 })) as unknown as Judge;
const heading = "Vegetable Price Retail Price Units";

// Six price/column swaps received a passing grade in the December 25 call records.
for (const [language, crop, state, market, low, high] of [
  ["Hindi", "Brinjal", "Uttar Pradesh", 32, 35, 42],
  ["Telugu", "Brinjal", "Andhra Pradesh", 32, 35, 42],
  ["Telugu", "Onion Big", "Telangana", 52, 57, 68],
  ["Kannada", "Brinjal", "Karnataka", 42, 46, 55],
  ["Malayalam", "Brinjal", "Kerala", 38, 42, 49],
  ["Bengali", "Brinjal", "West Bengal", 34, 37, 44],
] as const) {
  test(`${language} ${crop} • reject a market price described as retail even when the judge agrees`, async () => {
    const quotes = [`${state} today's Vegetable Price`, heading, `${crop} ₹${market} ₹${low} - ${high} 1kg`];
    const facts = { question: `Price of ${crop}`, quotes, pageText: quotes.join("\n") };
    const bad = await checkProof(
      {
        ...facts,
        answer: `The usual retail price of ${crop} in ${state} is ₹${market} per kg (retail range ₹${low} - ${high}).`,
      },
      alwaysYes,
    );
    assert.equal(bad.ok, false);
    assert.match(bad.problem!, /market price/);
    const ok = await checkProof(
      {
        ...facts,
        answer: `The usual ${crop} market price in ${state} is ₹${market} per kg, retail ₹${low} to ₹${high} per kg.`,
      },
      alwaysYes,
    );
    assert.equal(ok.ok, true, ok.problem);
  });
}

test("a state price cannot silently become a village quote or a different retail range", () => {
  const quotes = ["Andhra Pradesh today's Vegetable Price", heading, "Brinjal ₹32 ₹35 - 42 1kg"];
  const page = quotes.join("\n");
  for (const bad of [
    "Dommeru market price is ₹32.",
    "Andhra Pradesh retail ₹35–40.",
    "Andhra Pradesh retail ₹35–42 per quintal.",
  ]) {
    assert.ok(priceColumnProblem(bad, quotes, page), bad);
  }
  assert.ok(
    priceColumnProblem(
      "Andhra Pradesh market price ₹32",
      quotes,
      page.replace("₹32", "₹30") + "\nOnion ₹32 ₹36 - 41 1kg",
    ),
  );
  assert.ok(priceColumnProblem("Dommeru market price ₹32", quotes.slice(1), page));
});

test("the spoken price must retain the column, market and cost basis", async () => {
  const flags = (async () => ({ priceColumn: 0.98 })) as unknown as Judge;
  assert.match((await misspoken("Retail 32", "Market ₹32, retail ₹35–42", "English", flags, now))!, /column/);
});

const input: Comparison = {
  item: "Tomato",
  quantityKg: 500,
  markets: [
    { name: "Madanapalle", district: "Annamayya", state: "Andhra Pradesh", transport: 600, commissionPct: 0 },
    { name: "Chittoor", district: "Chittoor", state: "Andhra Pradesh", transport: 1400, commissionPct: 2 },
  ],
};
const unit = "All rates in ₹/quintal (100 kg).";
const cols = "Commodity\tVariety / Grade\tMin\tMax\tModal\tDate";
const at = "2026-12-25";
const page = (market: string, price: string, grade = "Red · FAQ", day = at) =>
  `${market} Mandi Bhav Today\n${unit}\n${cols}\nTomato\t${grade}\t₹2,000\t₹4,000\t₹${price}\t${day}`;
const first = page("Madanapalle", "2,800");
const second = page("Chittoor", "3,300");
const fake = (a: string, b: string, redirect = false) => {
  const events: TaskEvent[] = [];
  let closed = 0;
  const hooks: TaskHooks = {
    signal: new AbortController().signal,
    emit: (e) => events.push(e),
    confirm: async () => false,
    ask: async () => assert.fail("All necessary details were given"),
  };
  const open = async () => {
    let url: string;
    return {
      async openUntil(address: string, good: (text: string) => boolean) {
        url = address;
        const text = address.endsWith("/chittoor") ? b : a;
        good(text);
        if (!text) throw new Error("offline");
        return text;
      },
      observe: async () => ({ url: redirect ? "https://example.org" : url, title: "", screenshot: "" }),
      close: async () => {
        closed++;
      },
    } as unknown as OperatorBrowser;
  };
  return {
    hooks,
    open,
    run: (request = input) => compareMarkets(request, hooks, { navigator: { open } }, now),
    events,
    closed: () => closed,
  };
};

test("the Annamayya spelling alias identifies one mandi and cannot enter the same comparison twice", async () => {
  const a = input.markets[0]!;
  assert.ok(!validComparison({ ...input, markets: [a, { ...a, name: "Madanapalli" }] }));
  const checked = await fake(first.replace("Madanapalle", "Madanapalli"), second).run();
  assert.equal(checked.status, "done");
  assert.match(checked.sources![1]!.url, /annamayya\/madanapalli$/);
  assert.equal((await fake(first.replace("Madanapalle", "Madanapuram"), second).run()).status, "failed");
});

test("validates all model input before opening a source", async () => {
  assert.ok(validComparison(input));
  const one = input.markets[0]!;
  for (const bad of [
    null,
    2,
    "bad",
    {},
    { ...input, url: "fake" },
    { ...input, grade: {} },
    { ...input, markets: [] },
    ...[0, 0.0001, -1, Infinity, NaN, "200", null].map((quantityKg) => ({ ...input, quantityKg })),
    ...[
      undefined,
      null,
      one,
      { ...one, name: "Madanapalle Mandi" },
      { ...one, name: "A", url: "fake" },
      { ...one, name: "Chittoor", transport: -1 },
      { ...one, name: "Chittoor", commissionPct: 101 },
      { ...one, name: "Chittoor", transport: null },
      { ...one, name: "https://example.org" },
    ].map((option) => ({ ...input, markets: [one, option] })),
  ]) {
    assert.equal(validComparison(bad), false);
    assert.equal((await fake(first, second).run(bad as Comparison)).status, "failed");
  }
});

test("compare after freight and commission with the source for each destination", async () => {
  const service = fake(first, second);
  const result = await service.run();
  assert.equal(result.status, "done");
  assert.match(result.answer, /Chittoor ₹14,770, Madanapalle ₹13,400/);
  assert.match(result.answer, /leads by ₹1,370/);
  assert.match(result.url, /\/chittoor\/chittoor$/);
  assert.equal(result.sources?.length, 2);
  assert.match(result.sources![1]!.url, /annamayya\/madanapalli$/);
  assert.ok(result.sources![1]!.quotes.some((line) => line.includes("₹2,800")));
  assert.equal(service.closed(), 2);
  assert.equal(service.events.filter((e) => e.type === "screen").length, 2);
  assert.ok(service.events.some((e) => e.type === "step" && e.text.includes("₹330")));
});

test("the highest price can lose after transport, and equal proceeds are reported as a tie", async () => {
  const less = await fake(first, page("Chittoor", "2,900")).run();
  assert.equal(less.status, "done");
  assert.match(less.answer, /Madanapalle leads/);
  const same = await fake(first, second).run({
    ...input,
    markets: [input.markets[0]!, { ...input.markets[1]!, transport: 3100, commissionPct: 0 }],
  });
  assert.equal(same.status, "done");
  assert.match(same.answer, /tied/);
  assert.deepEqual(proceeds(15500, 1, { transport: 1.01, commissionPct: 10 }), {
    gross: 155,
    commission: 16,
    transport: 101,
    net: 38,
  });
});

test("do not invent prices or compare different days, grades, markets or units", async () => {
  for (const bad of [
    "",
    second.replace("Chittoor", "Tirupati"),
    second.replace(unit, "Rates in ₹ per kg"),
    second.replace("FAQ", "B"),
    second.replace("Tomato", "Tomato Hybrid"),
    second.replace("₹3,300", "₹7,900"),
    second.replace(at, "2026-12-26"),
    second.replace(at, "2026-11-30"),
    second.replace(at, "2026-12-24"),
    second.replace("Min\tMax", "Max\tMin"),
  ]) {
    const service = fake(first, bad);
    assert.equal((await service.run()).status, "failed", bad);
    assert.equal(service.closed(), 2);
  }
  assert.equal((await fake(first, second, true).run()).status, "failed");
  assert.equal((await fake(first, second).run({ ...input, grade: "Hybrid" })).status, "failed");
});

test("a long introduction that names the unit does not hide a full market table", async () => {
  const intro = "Rates here are in ₹/quintal. " + "Farmers bring their crops from many villages. ".repeat(8);
  const long = (text: string) => text.replace(unit, intro + "\n" + unit);
  assert.equal((await fake(long(first), long(second)).run()).status, "done");
});

test("a crop is known by every name a mandi uses, and never mixed up with another crop", () => {
  for (const [cell, item] of [
    ["Arhar(Tur/Red Gram)(Whole)", "tur"],
    ["Bengal Gram(Gram)(Whole)", "chana"],
    ["Black Gram(Urd Beans)(Whole)", "urad"],
    ["Green Gram(Moong)(Whole)", "moong dal".split(" ")[0]!],
    ["Dry Chillies", "dry chilli"],
    ["Chili Red", "red chillies"],
    ["Cumin Seed(Jeera)", "jeera"],
    ["Beans", "beans"],
    ["Paddy(Dhan)(Common)", "paddy"],
    ["Potato", "potatoes"],
    ["Tomato", "tomato"],
  ] as const)
    assert.ok(isCrop(cell, item), `${cell} is ${item}`);
  for (const [cell, item] of [
    ["Sweet Potato", "potato"],
    ["Onion Green", "onion"],
    ["Tomato Hybrid", "tomato"],
    ["Arhar Dal(Tur)", "tur"],
    ["Bengal Gram Dal(Chana Dal)", "chana"],
    ["Green Chilli", "dry chilli"],
    ["Cluster beans", "beans"],
    ["Mustard Oil", "mustard"],
    ["Turmeric (raw)", "turmeric"],
    ["Tamarind Seed", "tamarind"],
    ["Ground Nut Seed", "groundnut"],
    ["Coconut Seed", "coconut"],
  ] as const)
    assert.ok(!isCrop(cell, item), `${cell} is not ${item}`);
  assert.ok(
    startsWithCrop("Dry Chillies Teja", "dry chilli") && startsWithCrop("Arhar(Tur/Red Gram)(Whole) FAQ", "tur"),
  );
  assert.ok(!startsWithCrop("Bengal Gram Dal(Chana Dal) FAQ", "chana") && !startsWithCrop("Onion Green FAQ", "onion"));
});

test("a support price per quintal is not mistaken for a mandi table", () => {
  const line = "The MSP of common paddy for 2026-27 is ₹2,369 per quintal.";
  assert.equal(priceColumnProblem("The support price of paddy is ₹2,369 per quintal.", [line], line), null);
});

test("a request must distinguish different grades reported on the same day", async () => {
  const another = "\n〃\tWhite · FAQ\t₹2,000\t₹4,000\t₹2,900\t2026-12-25";
  const service = fake(first + another, second + another);
  assert.equal((await service.run()).status, "failed");
  const result = await service.run({ ...input, grade: "White" });
  assert.equal(result.status, "done");
  assert.match(result.answer, /White/);
});

test("modal column, dates and quote structure survive verification", () => {
  const row = "Tomato Red ₹2,000 ₹3,000 ₹2,300 2026-12-24";
  assert.equal(mandiRow(row)?.modal, 230000);
  assert.ok(priceColumnProblem("Tomato modal ₹2,000", [row], [unit, row].join("\n")));
  assert.ok(priceColumnProblem("Tomato ₹2,000 modal", [row], [unit, row].join("\n")));
  assert.ok(priceColumnProblem("Tomato modal ₹2,000", ["Tomato ₹2,000"], [unit, row].join("\n")));
  const other = "Tomato Local ₹1,000 ₹2,000 ₹1,600 2026-12-24";
  assert.ok(priceColumnProblem("Tomato modal ₹2,000", [row, other], [unit, row, other].join("\n")));
  assert.equal(
    priceColumnProblem("Minimum ₹2,000, maximum ₹3,000, modal ₹2,300 per quintal.", [row], [unit, row].join("\n")),
    null,
  );
  assert.equal(mandiRow(row.replace("12-24", "02-30")), null);
  assert.equal(newestAge("Tomato\t2026-12-26", "Tomato", now), null);
});

type Quote = Extract<TaskResult, { status: "done" }>;
type Alert = Pick<Watch, "condition" | "about" | "task">;
const quote: Quote = {
  status: "done",
  answer: "The model could have rounded this price to ₹13 per kg.",
  steps: 1,
  support: 1,
  official: false,
  site: "Mandi Bhav India",
  url: "https://mandibhavindia.in/en/mandi/gujarat/rajkot/gondal",
  quotes: ["Gondal Mandi Bhav Today", "Onion Red · FAQ ₹705 ₹3,055 ₹1,205 2026-12-25", unit],
};
const alert: Alert = {
  task: { goal: "Price of onion in Gondal", item: "Onion", siteId: "mandis", search: "Gondal", state: "Gujarat" },
  condition: { test: "above", number: 12.05, per: "kg" },
  about: "the onion price exceeds ₹12.05 per kg",
};

test("threshold uses the exact local modal amount in matching units, never a rounded reply", () => {
  assert.equal(marketAlert(alert, quote, now)?.met, false);
  const met = marketAlert({ ...alert, condition: { test: "above", number: 12.04, per: "kg" } }, quote, now);
  assert.equal(met?.met, true);
  assert.match(met!.answer!, /Gondal.+₹1,205 per quintal on 2026-12-25/);
  assert.equal(
    marketAlert({ ...alert, condition: { test: "below", number: 12_051, per: "tonne" } }, quote, now)?.met,
    true,
  );
  assert.equal(marketAlert({ ...alert, condition: { test: "happens", what: "Rain" } }, quote, now), null);
  const fuel = {
    about: "petrol price goes above ₹110",
    task: { goal: "Petrol price in Hyderabad", siteId: "web", item: "petrol" },
    condition: { test: "above", number: 110, per: "other" },
  } as Alert;
  assert.equal(marketAlert(fuel, quote, now), null, "the number itself is compared, not a mandi table");
});

test("unknown, stale, future, nonlocal or unitless observations must not cause a call", () => {
  const request = { ...alert, condition: { test: "above", number: 5, per: "kg" } } as const;
  for (const bad of [
    { ...quote, url: quote.url.replace("gondal", "surat") },
    { ...quote, url: quote.url.replace("gujarat", "punjab") },
    { ...quote, url: quote.url.replace("mandibhavindia.in", "example.org") },
    { ...quote, quotes: quote.quotes.slice(0, 2) },
    { ...quote, quotes: quote.quotes.map((s) => s.replace(at, "2026-12-26")) },
    { ...quote, quotes: quote.quotes.map((s) => s.replace(at, "2026-12-18")) },
    { ...quote, quotes: quote.quotes.map((s) => s.replace("Onion", "Tomato")) },
  ])
    assert.equal(marketAlert(request, bad, now)?.met, false);
  assert.equal(marketAlert({ ...request, about: "Retail price above ₹5" }, quote, now)?.met, false);
});

test("a state estimate is eligible only for a state request, and a retail range must cross entirely", () => {
  const state: Quote = {
    ...quote,
    url: "https://vegetablemarketprice.com/market/gujarat/today",
    quotes: ["Gujarat today's Vegetable Price", "December 25, 2026", heading, "Onion ₹32 ₹35 - 42 1kg"],
  };
  assert.equal(marketAlert(alert, state, now)?.met, false);
  const request = {
    ...alert,
    about: "Retail price of onions in Gujarat",
    task: { ...alert.task!, goal: "Price of onion in Gujarat", search: "Gujarat" },
  };
  assert.equal(marketAlert(request, state, now)?.met, true);
  const dated = (date: string) => ({
    ...state,
    quotes: state.quotes.map((line) => line.replace("December 25, 2026", date)),
  });
  assert.equal(marketAlert(request, dated("Select Date: < 25/Dec/2026"), now)?.met, true);
  assert.equal(marketAlert(request, dated("Select Date: < 26/Dec/2026"), now)?.met, false);
  assert.equal(marketAlert(request, dated("Select Date: < 31/Nov/2026"), new Date("2026-12-01T12:00:00Z"))?.met, false);
  assert.equal(marketAlert(request, { ...state, quotes: [...state.quotes, "24/Dec/2026"] }, now)?.met, false);
  assert.equal(
    marketAlert({ ...request, condition: { test: "above", number: 35, per: "kg" } }, state, now)?.met,
    false,
  );
  assert.equal(
    marketAlert({ ...request, condition: { test: "below", number: 42, per: "kg" } }, state, now)?.met,
    false,
  );
});

test("a callback needs one current row, exact mandi, date, variety and URL", async () => {
  const { hooks, open } = fake(first, second);
  const place = input.markets[0]!;
  const offer = await localQuote(place, "Tomato", hooks, now, open);
  assert.equal(offer?.modal, 280000);
  for (const [doc, redirect] of [
    [first, true],
    [second, false],
    [first.replace(at, "2026-12-24"), false],
    [first + "\n" + first.replace("Red", "Pink"), false],
  ] as const) {
    const f = fake(doc, second, redirect);
    assert.equal(await localQuote(place, "Tomato", f.hooks, now, f.open), null);
    assert.equal(f.closed(), 1);
  }
});
