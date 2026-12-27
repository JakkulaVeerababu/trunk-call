/**
 * Offline regression coverage for the crop-sale pilot. A case is one distinct input,
 * not one assertion. All text, prices and dates are fixtures. These timings measure
 * local computations only, never the speed or accuracy of real speech or websites.
 */
import assert from "node:assert/strict";
import { crossChecks, parseBenchmarks, validateBenchmarks } from "../src/operator/benchmarks.ts";
import { MarketTables } from "../src/operator/market-cache.ts";
import { mandiRow, priceColumnProblem } from "../src/operator/market-data.ts";
import { advantageDraft, comparisonDraft, confirmedAlert, pickupDraft } from "../src/operator/market-turn.ts";
import { current, marketAlert, proceeds, QUOTE_LIFE_MS, type QuoteBook } from "../src/operator/markets.ts";
import { type Advantage, pickupValue, validAdvantage, validPickup } from "../src/operator/offer.ts";
import { inIndia } from "../src/when.ts";

const start = performance.now();
let total = 0;
function suite(name: string, run: (check: (label: string, verify: () => void) => void) => void) {
  const at = performance.now(),
    inputs = new Set<string>();
  run((label, verify) => {
    assert(!inputs.has(label), "Duplicate case in " + name + " / " + label);
    inputs.add(label);
    try {
      verify();
    } catch (cause) {
      throw new Error(name + " / " + label, { cause });
    }
  });
  total += inputs.size;
  console.log(name.padEnd(28), String(inputs.size).padStart(4), "passed", (performance.now() - at).toFixed(1) + " ms");
}

const date = "2028-02-29",
  now = inIndia(date, "08:10")!;
const root = "https://mandibhavindia.in/en/mandi/";
const request = comparisonDraft(
  "Compare net proceeds for 500 kg of Tomato at Madanapalle, Annamayya, Andhra Pradesh (₹600 per trip, 0% commission) and Chittoor, Chittoor, Andhra Pradesh (₹1400 per trip, 2% commission). Use comparable mandi prices.",
)!;
const unit = "Prices in ₹ per quintal";
const book: QuoteBook = {
  request,
  checkedAt: now,
  offers: request.markets.map((market, i) => {
    const price = i ? 3300 : 2800;
    const row = mandiRow("Tomato Red ₹2500 ₹3900 ₹" + price + " " + date)!;
    return {
      ...row,
      market,
      grade: "Red",
      quotes: [row.row, unit],
      url: root + "andhra-pradesh/" + market.district.toLowerCase() + "/" + (i ? "chittoor" : "madanapalli"),
    };
  }),
};

suite("Sale proceeds", (check) => {
  // This independent numeric oracle stays below Number.MAX_SAFE_INTEGER even on
  // intermediate products. Include sub-kilo lots and exact half-gram rounding.
  for (const grams of [1, 125, 999, 1000, 15005, 500000, 999999])
    for (const rate of [1, 50000, 120505, 330000])
      for (const loss of [0, 125, 5000, 10000])
        for (const commission of [0, 235, 10000]) {
          check([grams, rate, loss, commission].join("/"), () => {
            const sold = Math.round((grams * (10000 - loss)) / 10000);
            const gross = Math.round((rate * sold) / 100000);
            const fee = Math.round((gross * commission) / 10000);
            const net = proceeds(rate, grams / 1000, {
              transport: 71.09,
              commissionPct: commission / 100,
              spoilagePct: loss / 100,
            });
            assert.deepEqual(net, { gross, commission: fee, transport: 7109, net: gross - fee - 7109 });
          });
        }
});

suite("Pickup negotiation", (check) => {
  for (const grams of [1, 5, 125, 333, 999, 1001, 500000, 2700001])
    for (const perKg of [0.01, 29, 147.57])
      for (const fee of [0, 1, 17555])
        for (const best of [-1, 1, 1477000]) {
          check([grams, perKg, fee, best].join("/"), () => {
            const deal = pickupValue(grams / 1000, { perKg, deductions: fee / 100 }, best);
            const paid = (price: number) => Math.round((price * grams) / 1000) - fee;
            const net = paid(Math.round(perKg * 100));
            if (net < 0) {
              assert.equal(deal, null);
              return;
            }
            assert.ok(deal);
            assert.equal(deal.net, net);
            assert.equal(deal.gap, best - net);
            assert.ok(Number.isSafeInteger(deal.target) && deal.target >= 0);
            assert.ok(paid(deal.target) >= best);
            if (deal.target > 0) assert.ok(paid(deal.target - 1) < best);
          });
        }
  for (const value of [-1, 0, 0.0001, Infinity, NaN, 1_000_001]) {
    check("invalid kg " + value, () => assert.equal(pickupValue(value, { perKg: 29, deductions: 0 }, 1), null));
    check("invalid offer " + value, () => assert.equal(validPickup({ perKg: value, deductions: 0 }), false));
  }
});

suite("Pickup language and consent", (check) => {
  for (const rate of [0.01, 29, 29.54, 1200])
    for (const cut of [0, 0.51, 150]) {
      const words = [
        "Compare pickup at ₹" + rate + " per kg with ₹" + cut + " deductions.",
        "పికప్ ధర కిలోకు ₹" + rate + ", మొత్తం కోతలు ₹" + cut + ". పోల్చండి.",
        "पिकअप भाव ₹" + rate + " प्रति किलो, कुल कटौती ₹" + cut + "। तुलना करें।",
        "pickup rate kg కి " + rate + " rupees, deductions " + cut + " compare చేయండి",
        "pickup rate " + rate + " per kg, total deductions " + cut + " compare करें",
      ];
      for (const text of words)
        check(text, () => assert.deepEqual(pickupDraft(text), { perKg: rate, deductions: cut }));
    }
  for (const text of [
    "Compare pickup at ₹29 per quintal with ₹0 deductions.",
    "Compare pickup at ₹29 per kg.",
    "Compare pickup at ₹29 per kg with ₹0 deductions. Also schedule it.",
    "pickup rate 30 per kg, compare करें",
  ]) {
    check(text, () => assert.equal(pickupDraft(text), null));
  }
  for (const text of ["yes", "అవును", "हाँ", "haan", "avunu", "हो", "ஆம்", "ಹೌದು", "അതെ", "হ্যাঁ", "ਹਾਂ", "હા", "ହଁ"]) {
    check(text, () => assert.ok(confirmedAlert(text)));
    check(text + " + correction", () => assert.equal(confirmedAlert(text + ", change the weight"), false));
  }
});

suite("Deadline and language", (check) => {
  for (const h of [8, 10, 11])
    for (const minimum of [0.01, 500, 1973.25]) {
      for (const line of [
        "Call me tomorrow before " + h + " AM if Chittoor beats pickup by at least ₹" + minimum + ".",
        "రేపు ఉదయం " + h + " గంటల ముందు పికప్ కంటే చిత్తూరులో కనీసం ₹" + minimum + " ఎక్కువ వస్తే కాల్ చేయండి.",
        "कल सुबह " + h + " बजे से पहले पिकअप से चित्तूर में कम से कम ₹" + minimum + " ज़्यादा मिले तो कॉल करें।",
      ])
        check(line, () =>
          assert.deepEqual(advantageDraft(line, now), {
            date: "2028-03-01",
            before: String(h).padStart(2, "0") + ":00",
            target: "Chittoor",
            baseline: "pickup",
            minimum,
          }),
        );
    }
  const starts = inIndia(date, "07:00")!;
  const base: Advantage = {
    test: "advantage",
    grade: "Red",
    number: 500,
    target: "Chittoor",
    baseline: "pickup",
    pickup: { perKg: 29, deductions: 0 },
    starts,
    deadline: starts + 3 * 3600000,
  };
  for (const minutes of [-1, 0, 1, 179, 840, 841]) {
    check("minutes " + minutes, () =>
      assert.equal(
        validAdvantage(request, { ...base, deadline: starts + minutes * 60000 }),
        minutes > 0 && minutes <= 840,
      ),
    );
  }
  for (const edit of [
    { number: 0 },
    { number: 0.001 },
    { pickup: undefined },
    { baseline: "Chittoor" },
    { target: "A different town" },
    { grade: "" },
  ]) {
    check("invalid " + JSON.stringify(edit), () => assert.ok(!validAdvantage(request, { ...base, ...edit })));
  }
});

suite("Price units and columns", (check) => {
  const goal = "Onion price in Gondal";
  const task = { goal, item: "Onion", siteId: "mandis", search: "Gondal", state: "Gujarat" };
  const row = "Onion Red ₹705 ₹3055 ₹1205 " + date;
  const quote = {
    status: "done" as const,
    answer: "₹99",
    steps: 1,
    support: 1,
    official: false,
    site: "Mandi Bhav India",
    url: root + "gujarat/rajkot/gondal",
    quotes: ["Gondal Mandi Bhav Today", row, unit],
  };
  for (const [column, rate] of [
    ["minimum", 705],
    ["modal", 1205],
    ["maximum", 3055],
  ] as const) {
    for (const per of ["kg", "quintal", "tonne"] as const)
      for (const test of ["above", "below"] as const)
        for (const difference of [-1, 0, 1]) {
          check([column, per, test, difference].join("/"), () => {
            const number = (rate * { kg: 1, quintal: 100, tonne: 1000 }[per] + difference) / 100;
            const observed = marketAlert({ task, about: column, condition: { test, number, per } }, quote, now);
            assert.equal(observed?.met, test === "above" ? difference < 0 : difference > 0);
          });
        }
    for (const quoted of [705, 1205, 3055])
      check(column + " ₹" + quoted, () => {
        assert.equal(priceColumnProblem(column + " ₹" + quoted, [row], row) === null, quoted === rate);
      });
  }
  for (const bad of [
    row.replace(date, "2028-02-15"),
    row.replace("1205", "300"),
    row.replace("Onion", "Tomato"),
    row.replace("1205", "5000"),
  ]) {
    check(bad, () =>
      assert.equal(
        marketAlert(
          { task, about: goal, condition: { test: "above", number: 1, per: "kg" } },
          { ...quote, quotes: [quote.quotes[0]!, bad, unit] },
          now,
        )?.met,
        false,
      ),
    );
  }
});

suite("Source checks", (check) => {
  const source = {
    source: "eNAM",
    url: "https://enam.gov.in/",
    market: "Chittoor",
    district: "Chittoor",
    state: "Andhra Pradesh",
    crop: "Tomato",
    grade: "Red",
    date,
    modalRupeesPerQuintal: 3300,
  };
  for (const rate of [3299.99, 3300, 3300.01])
    check("comparable " + rate, () => {
      const data = parseBenchmarks([{ ...source, modalRupeesPerQuintal: rate }]);
      assert.equal(crossChecks(book, data).length, 1);
      assert.equal(!!validateBenchmarks(book, data), rate !== 3300);
    });
  for (const edit of [
    { market: "Tirupati" },
    { district: "Other" },
    { state: "Other" },
    { crop: "Potato" },
    { grade: "Green" },
    { date: "2028-03-01" },
  ]) {
    check("unrelated " + JSON.stringify(edit), () =>
      assert.deepEqual(crossChecks(book, parseBenchmarks([{ ...source, ...edit }])), []),
    );
  }
  for (const edit of [
    { grade: "" },
    { date: "2028-02-30" },
    { url: "http://enam.gov.in/" },
    { url: "https://enam.gov.in.invalid/" },
    { url: "https://enam.gov.in/?name=test" },
    { modalRupeesPerQuintal: 0 },
    { modalRupeesPerQuintal: 12.001 },
    { source: "Other" },
    { extra: 1 },
  ]) {
    check("bad " + JSON.stringify(edit), () => assert.throws(() => parseBenchmarks([{ ...source, ...edit }])));
  }
  for (const age of [-1, 0, 1, QUOTE_LIFE_MS, QUOTE_LIFE_MS + 1]) {
    check("quote age " + age, () => assert.equal(current(book, now + age), age >= 0 && age <= QUOTE_LIFE_MS));
  }
});

suite("Cache isolation and expiry", (check) => {
  const url = book.offers[0]!.url;
  for (const delta of [-1, 0, 59999, 60000, 60001]) {
    check("table age " + delta, () => {
      const tables = new MarketTables();
      tables.put(url, "sample", now);
      assert.equal(tables.read(url, now + delta), delta >= 0 && delta < 60000 ? "sample" : undefined);
    });
  }
  check("midnight IST", () => {
    const tables = new MarketTables(),
      midnight = inIndia(date, "00:00")!;
    tables.put(url, "yesterday", midnight - 1);
    assert.equal(tables.read(url, midnight), undefined);
  });
  for (const [key, text] of [
    ["https://example.invalid/", "sample"],
    [url, ""],
    [url, "x".repeat(160001)],
  ] as const) {
    check(key + " size " + text.length, () => {
      const tables = new MarketTables();
      tables.put(key, text, now);
      assert.equal(tables.read(key, now), undefined);
    });
  }
  check("48 distinct pages", () => {
    const tables = new MarketTables();
    for (let i = 0; i < 49; i++) tables.put(root + i, "table " + i, now);
    assert.equal(tables.read(root + 0, now), undefined);
    for (let i = 1; i <= 48; i++) assert.equal(tables.read(root + i, now), "table " + i);
  });
});
assert(total >= 500);
console.log(
  total +
    " offline cases passed in " +
    (performance.now() - start).toFixed(1) +
    " ms. No live calls or network measurements.",
);
