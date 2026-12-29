import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

test("scheme tracker separates self-reported steps from eligibility and only exports a generic date", async () => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH });
  try {
    const origin = "http://localhost:8879",
      errors: string[] = [];
    const page = await browser.newPage({ serviceWorkers: "block" });
    page.setDefaultTimeout(6000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (
        url.origin !== origin ||
        url.search ||
        route.request().method() !== "GET" ||
        !/^\/(schemes\.(html|js|json|css)|theme\.js|(type|site)\.css|illustrations\/mark\.svg|fonts\/[\w-]+\.woff2)$/.test(
          url.pathname,
        )
      ) {
        errors.push(url.pathname);
        return route.abort();
      }
      return route.fulfill({ path: fileURLToPath(new URL("../public" + url.pathname, import.meta.url)) });
    });
    await page.goto(origin + "/schemes.html");
    await page.click("#tracker-title");
    await page.locator("#questions label").first().click();
    const draft = await page.getAttribute("#ask", "href");
    assert.ok(await page.isDisabled("#calendar"));
    await page.selectOption("#stage", "3");
    await page.fill("#follow-date", "2001-01-01");
    assert.ok(await page.isDisabled("#calendar"));
    assert.match(await page.innerText("#tracker-state"), /past due/);
    await page.fill("#follow-date", "2096-02-29");
    assert.equal(await page.getAttribute("#ask", "href"), draft);
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    for (const [lang, title] of [
      ["te", "పని చూడండి"],
      ["hi", "काम जाँचें"],
      ["en", "Check progress"],
    ] as const) {
      await page.selectOption("#language", lang);
      assert.equal(await page.inputValue("#stage"), "3");
      const download = page.waitForEvent("download");
      await page.click("#calendar");
      const stream = await (await download).createReadStream();
      let report = "";
      stream.setEncoding("utf-8");
      for await (const chunk of stream) report += chunk;
      assert.ok(report.startsWith("BEGIN:VCALENDAR\r\n") && report.endsWith("END:VCALENDAR\r\n"));
      assert.match(report, /DTSTART;VALUE=DATE:20960229\r\n/);
      assert.ok(report.includes("SUMMARY:" + title + "\r\n"));
      assert.doesNotMatch(report, /kisan|bima|PMFBY|ujjwala|answers|condition|yes|no|applied|https?:/i);
      assert.ok(report.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));
      for (const width of [320, 390, 775, 1150]) {
        await page.setViewportSize({ width, height: 770 });
        // The rules for the new width apply from the next frame.
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          width + " " + lang,
        );
      }
    }
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    await page.click("#remember");
    assert.deepEqual(await page.evaluate(() => Object.values(localStorage)), ['{"step":3,"day":"2096-02-29"}']);
    await page.click("#bima");
    assert.equal(await page.inputValue("#stage"), "0");
    await page.selectOption("#stage", "4");
    await page.click("#ujjwala");
    await page.selectOption("#stage", "5");
    assert.ok(await page.isDisabled("#follow-date"));
    assert.ok(await page.isDisabled("#calendar"));
    assert.equal(await page.getAttribute("#outcome", "data-state"), "start");
    await page.click("#remember");
    await page.reload();
    await page.click("#tracker-title");
    assert.equal(await page.inputValue("#stage"), "3");
    assert.equal(await page.inputValue("#follow-date"), "2096-02-29");
    assert.equal(await page.getAttribute("#outcome", "data-state"), "start");
    await page.click("#forget");
    assert.equal(await page.inputValue("#stage"), "0");
    assert.equal(await page.inputValue("#follow-date"), "");
    await page.click("#bima");
    assert.equal(await page.inputValue("#stage"), "0");
    await page.click("#ujjwala");
    assert.equal(await page.inputValue("#stage"), "5");
    await page.click("#forget");
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
