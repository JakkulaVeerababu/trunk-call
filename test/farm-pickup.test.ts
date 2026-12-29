import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { advantageDraft } from "../src/operator/market-turn.ts";

test("pickup worksheet compares, simulates a deadline, drafts and records anonymously without a server", async () => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH });
  try {
    const origin = "http://localhost:8856",
      errors: string[] = [];
    const page = await browser.newPage({ serviceWorkers: "block", reducedMotion: "reduce" });
    page.setDefaultTimeout(6000);
    page.on("pageerror", (e) => errors.push(e.message));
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
    await page.goto(origin + "/tour.html#pickup");
    await page.waitForSelector("#receipt:visible");
    assert.ok(await page.isVisible("#agreed"));
    assert.ok(await page.isHidden("#offer-result"));
    await page.check("#agreed");
    assert.equal(await page.innerText("#pickup-net"), "₹14,500");
    assert.equal(await page.innerText("#match-rate"), "₹29.54");
    assert.match(await page.innerText("#negotiation"), /Chittoor leads by ₹270/);
    await page.click("#rehearse summary");
    assert.match(await page.innerText("#speech-line"), /500 kg.*₹29\.54.*₹0.*pay/);
    await page.selectOption("#speech-scene", "driver");
    assert.match(await page.innerText("#speech-line"), /500 kg.*Chittoor.*₹1,170/);
    await page.fill("#trip-b", "800");
    assert.match(await page.innerText("#speech-line"), /Chittoor.*₹800/);
    await page.click("#change");
    assert.match(await page.innerText("#negotiation"), /Pickup leads by ₹1,100/);
    assert.equal(await page.innerText("#match-rate"), "₹29");
    assert.match(await page.innerText("#speech-line"), /free transport misses/);
    await page.selectOption("#speech-scene", "no-buyer");
    assert.match(await page.innerText("#speech-line"), /Madanapalle.*₹13,400.*₹230/);
    await page.selectOption("#speech-scene", "no-truck");
    assert.match(await page.innerText("#speech-line"), /pickup leaves ₹14,500/);
    await page.selectOption("#speech-scene", "both");
    assert.match(await page.innerText("#speech-line"), /Neither option/);
    await page.selectOption("#speech-scene", "buyer");
    assert.match(await page.innerText("#speech-line"), /₹29 per kg/);
    await page.fill("#kg", "10");
    assert.equal(await page.innerText("#speech-line"), "");
    await page.check("#agreed");
    assert.match(await page.innerText("#negotiation"), /Even the best trip loses ₹320/);
    assert.equal(await page.innerText("#match-rate"), "₹29");
    await page.fill("#kg", "500");
    await page.check("#agreed");
    await page.fill("#trip-b", "1400");
    await page.click("#simulate summary");
    await page.click("#start-preview");
    assert.match(await page.innerText("#preview-result"), /Waiting.*₹500/);
    await page.click("#next-quote button");
    assert.match(await page.innerText("#preview-result"), /₹760.*trigger a call/);
    assert.equal(await page.innerText("#mandi-net"), "₹14,770");
    await page.fill("#arrives", "10:00");
    await page.click("#next-quote button");
    assert.match(await page.innerText("#preview-result"), /Deadline passed/);
    await page.fill("#minimum", "270");
    assert.ok(await page.isHidden("#preview-result"));
    await page.click("#start-preview");
    assert.match(await page.innerText("#preview-result"), /trigger a call/);
    await page.click("#start-preview");
    assert.match(await page.innerText("#preview-result"), /08:00.*trigger a call/);
    await page.click("#handover summary");
    await page.selectOption("#question", "forecast");
    for (const lang of ["te", "hi", "en"]) {
      await page.selectOption("#offer-lang", lang);
      const href = new URL((await page.getAttribute("#ask-offer", "href"))!, origin);
      assert.equal(href.pathname, "/keypad.html");
      assert.equal(href.search, "?lang=" + lang);
      const draft = decodeURIComponent(href.hash.slice(7));
      assert.ok(draft.includes("500") && draft.includes("1400") && !draft.includes("3400"));
      assert.equal(await page.getAttribute("#negotiation", "lang"), lang);
      assert.equal(await page.getAttribute("#speech-line", "lang"), lang);
      assert.match(await page.innerText("#speech-line"), /500.*₹29.54.*₹0/);
      assert.match(await page.innerText("#follow-up"), /₹29.*₹0/);
      assert.equal(await page.getAttribute("#watch-words", "lang"), lang);
      assert.match(await page.innerText("#watch-words"), /10.*₹270/);
      const template = await page.innerText("#watch-words");
      assert.equal(await page.innerText("#final-check"), "09:45 IST");
      await page.check("#either-way");
      const action = advantageDraft(await page.innerText("#watch-words"));
      assert.equal(action?.eitherWay, true);
      assert.equal(action?.minimum, 270);
      await page.uncheck("#either-way");
      assert.equal(await page.innerText("#watch-words"), template);
      assert.match(await page.innerText("#negotiation"), /₹29.54/);
    }
    await page.click("#settlement summary");
    await page.fill("#accepted", "499");
    await page.fill("#actual", "30");
    await page.fill("#charges", "100");
    await page.click("#sale button[type=submit]");
    assert.match(await page.innerText("#sale-result"), /₹14,500.*₹14,870.*\+₹370/);
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    const download = page.waitForEvent("download");
    await page.click("#export-sale");
    const stream = await (await download).createReadStream();
    let report = "";
    for await (const chunk of stream) report += chunk.toString();
    assert.equal(
      report,
      "channel,estimated_inr,self_reported_net_inr,difference_inr\r\npickup,14500.00,14870.00,370.00\r\n",
    );
    await page.selectOption("#sold-to", "b");
    await page.check("#private-copy");
    await page.click("#sale button[type=submit]");
    assert.match(await page.innerText("#last-sale"), /Mandi.*₹14,770.*₹14,870.*\+₹100/);
    for (const width of [320, 390, 540, 871, 1100]) {
      await page.setViewportSize({ width, height: 750 });
      // The rules for the new width apply from the next frame.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        "Overflow at " + width,
      );
    }
    await page.fill("#cuts", "14501");
    assert.ok(await page.isDisabled("#agreed"));
    assert.ok(await page.isHidden("#offer-options"));
    await page.fill("#cuts", "0.01");
    assert.ok(!(await page.isChecked("#agreed")));
    await page.check("#agreed");
    assert.equal(await page.innerText("#match-rate"), "₹29.55");
    await page.fill("#kg", "0");
    assert.ok(await page.isHidden("#offer-result"));
    assert.equal(await page.getAttribute("#ask-offer", "href"), null);
    await page.reload();
    await page.waitForSelector("#last-sale:visible");
    assert.match(await page.innerText("#last-sale"), /Mandi.*₹14,770/);
    await page.click("#clear-sale");
    assert.equal(await page.evaluate(() => localStorage.length), 0);
    assert.ok(await page.isHidden("#saved-sale"));
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
