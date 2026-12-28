import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { DialLimit } from "../src/dial-limit.ts";

const origin = "http://localhost:8821";
test("checking callback capacity never spends a dial and resets on the Indian day", () => {
  const limit = new DialLimit(":memory:");
  const at = Date.parse("2026-12-28T18:29:59Z");
  try {
    assert.equal(limit.available(0, at), false);
    assert.ok(limit.available(1, at));
    assert.ok(limit.available(1, at));
    assert.ok(limit.take(1, at));
    assert.equal(limit.available(1, at), false);
    assert.ok(limit.available(1, at + 1000));
  } finally {
    limit.close();
  }
});
test("a farmer can compare a trip and keep a sale privately without a live API or background storage", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 780 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket("**/*", (s) => {
    errors.push("Unexpected socket");
    void s.close();
  });
  await page.route("**/*", (r) => {
    const req = r.request(),
      url = new URL(req.url());
    if (url.origin === origin && req.method() === "GET") {
      if (url.pathname === "/keypad.html") return r.fulfill({ body: "Draft handoff", contentType: "text/html" });
      if (/^\/(?:[\w-]+\/)*[\w.-]+\.(?:html|js|css|svg|jpg|woff2)$/.test(url.pathname))
        return r.fulfill({ path: fileURLToPath(new URL("../public" + url.pathname, import.meta.url)) });
    }
    errors.push(req.url());
    return r.abort();
  });
  await page.goto(origin + "/harvest.html");
  await page.click("#example");
  await page.waitForSelector("#goal:visible");
  assert.equal(await page.innerText("#goal"), "₹15,000");
  assert.match(await page.innerText("#math"), /₹760 more.*₹1,660/);
  assert.equal(await page.evaluate(() => localStorage.length), 0);
  assert.ok(await page.isDisabled("#save"));
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    // The rules for the new width apply from the next frame.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "overflow " + width);
  }
  await page.fill("#first-fare", "2200");
  assert.ok(await page.isHidden("#review"));
  await page.click("#crop-form button.loud");
  await page.fill("#rate", "34");
  await page.click("#quote button");
  assert.match(await page.innerText("#math"), /₹40 less/);
  await page.check("#consent");
  await page.click("#save");
  await page.reload();
  assert.equal(await page.locator("#book article").count(), 1);
  await page.getByText("Record sale", { exact: true }).click();
  await page.fill("#accepted", "499");
  await page.fill("#actual", "30");
  await page.fill("#paid", "100");
  await page.click("#sold button.loud");
  await page.waitForSelector("#complete", { state: "hidden" });
  assert.match(await page.innerText("#book"), /₹14,870.*₹130 below/);
  await page.getByText("Reuse inputs", { exact: true }).click();
  assert.equal(await page.inputValue("#first-fare"), "2200");
  page.once("dialog", (d) => void d.accept());
  await page.click("#forget");
  assert.equal(await page.evaluate(() => localStorage.length), 0);
  await page.click("#example");
  await page.locator("#drafts summary").first().click();
  await page.locator("#drafts button").first().click();
  await page.waitForURL(origin + "/keypad.html#harvest");
  const q = await page.evaluate(() => JSON.parse(sessionStorage.getItem("trunk.harvest.review") || "null"));
  assert.match(q.text, /500 kg of Tomato.*Chittoor.*1400.*Madanapalle/);
  assert.deepEqual(errors, []);
});
