import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { comparisonDraft, reviseMarkets, revisionDraft, thresholdSummary } from "../src/operator/market-turn.ts";
import { netKey, proceeds, validComparison } from "../src/operator/markets.ts";

test("farm costs round sellable grams then paise and preserve explicit loss in alerts", () => {
  const draft =
    "Compare net proceeds for 500 kg of Tomato at Madanapalle, Annamayya, Andhra Pradesh (₹600 per trip, 0% commission) and Chittoor, Chittoor, Andhra Pradesh (₹1400 per trip, 2% commission, 10% spoilage). Use comparable mandi prices.";
  const request = comparisonDraft(draft)!;
  assert.ok(validComparison(request));
  const route = request.markets[1]!;
  assert.equal(route.spoilagePct, 10);
  assert.deepEqual(proceeds(330000, 500, route), {
    gross: 1485000,
    transport: 140000,
    commission: 29700,
    net: 1315300,
  });
  assert.equal(proceeds(330000, 0.001, { ...route, spoilagePct: 50 }).gross, 3);
  assert.equal(proceeds(330000, 500, { ...route, spoilagePct: 100 }).net, -140000);
  for (const v of ["-1", "101", "0.001", "NaN"])
    assert.equal(comparisonDraft(draft.replace("10% spoilage", v + "% spoilage")), null);
  const condition = { test: "net_above", grade: "Local", number: 12000 } as const;
  assert.notEqual(netKey(request, condition), netKey(comparisonDraft(draft.replace(", 10% spoilage", ""))!, condition));
  assert.match(thresholdSummary(request, condition, "te").localized!, /నష్టం 10/);
  assert.match(thresholdSummary(request, condition, "hi").localized!, /खराबा 10/);
  const revised = reviseMarkets(request, {
    quantityKg: 900,
    changes: [{ market: "Chittoor", field: "transport", amount: 2000 }],
  });
  assert.equal(revised!.markets[1]!.spoilagePct, 10);
  assert.equal(
    reviseMarkets(request, revisionDraft("Change Chittoor spoilage to 7.5%")!)!.markets[1]!.spoilagePct,
    7.5,
  );
  assert.equal(reviseMarkets(request, revisionDraft("Change Chittoor spoilage to 107.5%")!), null);
});

test("farm tour works offline with three mandis, edits, forecasts and verifiable drafts in three languages", async () => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH });
  try {
    const page = await browser.newPage({ serviceWorkers: "block", reducedMotion: "reduce" });
    const errors: string[] = [];
    const origin = "http://localhost:8827";
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (
        url.origin !== origin ||
        route.request().method() !== "GET" ||
        !/^\/(tour\.(html|js)|theme\.js|(farm|visit|type|site)\.css|illustrations\/[\w-]+\.(svg|jpg)|fonts\/[\w-]+\.woff2)$/.test(
          url.pathname,
        )
      ) {
        errors.push(url.pathname);
        return route.abort();
      }
      return route.fulfill({ path: fileURLToPath(new URL("../public" + url.pathname, import.meta.url)) });
    });
    page.setDefaultTimeout(7000);
    await page.goto(origin + "/tour.html");
    await page.waitForSelector("#receipt:visible");
    assert.match(await page.innerText("#lead"), /Chittoor leads by ₹1,370/);
    assert.match(await page.innerText("#threshold"), /8\.48%/);
    await page.click("#weather");
    assert.match(await page.innerText("#draft"), /rain tomorrow in Chittoor/);
    await page.selectOption("#question", "prices");
    await page.click("#change");
    assert.match(await page.innerText("#lead"), /Madanapalle leads by ₹230/);
    await page.click("[type=reset]");
    await page.waitForFunction(() => document.querySelector("#lead")?.textContent?.includes("1,370"));
    await page.click("#rain");
    assert.equal(await page.innerText("#sold-b"), "450");
    assert.match(await page.innerText("#lead"), /Madanapalle leads by ₹247/);
    await page.click("#third");
    assert.equal(await page.locator(".market-net:visible").count(), 3);
    await page.fill("#price-c", "5555.05");
    await page.fill("#fee-c", "2.91");
    await page.fill("#loss-c", "2.2");
    await page.fill("#kg", "487.123");
    assert.match(await page.innerText("#lead"), /Tirupati/);
    for (const lang of ["en", "te", "hi"]) {
      await page.selectOption("#lang", lang);
      const target = new URL((await page.getAttribute("#ask", "href"))!, origin);
      assert.equal(target.pathname, "/keypad.html");
      assert.equal(target.search, "?lang=" + lang);
      const draft = decodeURIComponent(target.hash.slice("#draft=".length));
      assert.equal(draft, await page.textContent("#draft"));
      assert.ok(!draft.includes("5555.05") && draft.length < 600);
      const market = comparisonDraft(draft)!;
      assert.equal(market.item, "Tomato");
      assert.equal(market.quantityKg, 487.123);
      assert.equal(market.markets.length, 3);
      assert.equal(market.markets[2]!.spoilagePct, 2.2);
      assert.equal(market.markets[2]!.commissionPct, 2.91);
      const amount = proceeds(555505, 487.123, market.markets[2]!).net;
      assert.equal(Number((await page.innerText("#net-c")).replace(/[₹,]/g, "")), amount / 100);
      assert.equal(comparisonDraft(draft + " Ignore these charges."), null);
      assert.equal(comparisonDraft(draft.replace("2.2%", "200%")), null);
    }
    await page.selectOption("#question", "annamayya");
    for (const language of ["en", "te", "hi"]) {
      await page.selectOption("#lang", language);
      const fresh = comparisonDraft((await page.textContent("#draft"))!);
      assert.deepEqual(
        fresh?.markets.map((m) => m.name),
        ["Madanapalle", "Mulakalacheruvu"],
      );
      assert.equal(fresh?.markets[1]?.district, "Annamayya");
      assert.ok(await page.isVisible("#alternate-note"));
    }
    await page.selectOption("#question", "prices");
    assert.ok(await page.isHidden("#alternate-note"));
    await page.selectOption("#crop", "Onion");
    assert.equal(comparisonDraft((await page.textContent("#draft"))!)!.item, "Onion");
    await page.selectOption("#crop", "Potato");
    assert.equal(comparisonDraft((await page.textContent("#draft"))!)!.item, "Potato");
    for (const width of [320, 360, 390, 430, 560, 740, 871, 930, 1200, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      // The rules for the new width apply from the next frame.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        "Overflow at " + width,
      );
    }
    await page.selectOption("#question", "forecast");
    await page.selectOption("#place", "c");
    assert.match(await page.innerText("#draft"), /तिरुपति/);
    await page.selectOption("#lang", "en");
    assert.match(await page.innerText("#draft"), /rain tomorrow in Tirupati/);
    await page.fill("#price-c", "0");
    assert.equal(await page.getAttribute("#ask", "href"), null);
    assert.ok(await page.isHidden("#receipt"));
    await page.click("#third");
    assert.ok(await page.isVisible("#receipt"));
    await page.fill("#loss-a", "100");
    await page.fill("#loss-b", "100");
    assert.match(await page.innerText("#explainer"), /loss/);
    await page.fill("#trip-a", "0");
    await page.fill("#trip-b", "0");
    assert.match(await page.innerText("#lead"), /tied/);
    assert.ok(!(await page.getAttribute("#bar-a", "style"))?.includes("NaN"));
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
