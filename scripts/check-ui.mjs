// Start a local preview first. This test never needs keys, microphone or an outside service.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const base = new URL(process.argv[2] || "http://127.0.0.1:8787/");
assert.equal(base.protocol, "http:");
assert.ok(["localhost", "127.0.0.1"].includes(base.hostname));
const { examples } = JSON.parse(await readFile(new URL("../public/samples/index.json", import.meta.url), "utf8"));
assert.equal(examples.length, 11);
const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH });
const widths = [320, 360, 390, 430, 600, 750, 751, 800, 980, 1024, 1150, 1280, 1440, 1680, 1920];
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push(r.status() + " " + r.url());
  });
  page.setDefaultTimeout(6000);
  await page.exposeFunction("microphoneRequested", () => errors.push("mic requested"));
  await page.addInitScript(() => {
    if (navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = async () => {
        await window.microphoneRequested();
        throw Error("mic requested");
      };
  });
  await page.route("**/*", (r) => {
    const req = r.request();
    const u = new URL(req.url());
    if (
      u.origin !== base.origin ||
      req.method() !== "GET" ||
      (u.pathname.startsWith("/api/") && !["/api/info", "/api/report", "/api/field-outcomes"].includes(u.pathname))
    ) {
      errors.push(req.method() + " " + u.pathname);
      return r.abort();
    }
    return r.continue();
  });
  let enteringKeypad = false;
  await page.routeWebSocket("**/*", (socket) => {
    // The keypad opens a standby line. Keep even that connection offline.
    if (!enteringKeypad || socket.url() !== "ws://" + base.host + "/line")
      errors.push("unexpected socket " + socket.url());
    socket.close();
  });
  const layout = async (width) => {
    // A busy computer can need a few frames to apply the rules of a new width. A real overflow stays.
    const fits = () => document.documentElement.scrollWidth <= innerWidth + 1;
    await page.waitForFunction(fits, undefined, { timeout: 2000 }).catch(() => {});
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 1, width + "px viewport overflows by " + overflow);
  };
  await page.goto(base.href);
  await page.waitForSelector("#hear:enabled");
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator("#languages option").count(), 11);
  assert.equal(await page.locator("#calls > li").count(), 11);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    await layout(width);
    await page.click("#desk-switch");
    await layout(width);
    await page.keyboard.press("Escape");
    await page.waitForSelector("#tool-menu", { state: "hidden" });
  }
  console.log("Home, all 11 calls and the menu fit " + widths.length + " viewport widths.");
  await page.setViewportSize({ width: 320, height: 664 });
  for (const item of examples) {
    await page.selectOption("#languages", item.id);
    assert.equal(await page.textContent("#chosen"), item.language);
    const card = page.locator('[data-language="' + item.id + '"]');
    assert.equal(await card.locator("b").textContent(), item.says);
    assert.ok(
      await card.evaluate(
        (node) => node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1,
      ),
      "card overflow in " + item.language,
    );
    assert.equal(await page.getAttribute("#go-live", "href"), "/keypad.html?lang=" + item.id);
    const row = page.locator('[data-sample="' + item.id + '"]');
    await row.locator(".ask").click();
    await page.waitForFunction((id) => {
      const a = document.getElementById("audio");
      return a.currentSrc.endsWith("/" + id + ".mp3") && a.readyState >= 2 && a.currentTime > 0;
    }, item.id);
    assert.equal(await row.locator(".ask b").textContent(), item.says);
    assert.equal(await row.locator(".said").textContent(), item.spoken);
    assert.equal(await row.locator(".source a").getAttribute("href"), item.url);
    assert.ok(
      await row.evaluate((card) =>
        [...card.querySelectorAll(".fact strong, .fact p, .ask b")].every((el) => el.scrollWidth <= el.clientWidth + 1),
      ),
      "card overflow in " + item.language,
    );
    assert.equal(new URL(item.url).protocol, "https:");
    if (item.id !== "en") assert.equal(await row.locator(".answer").textContent(), item.answer);
    await layout(320);
    await row.locator(".ask i").click();
  }
  console.log("11 audio files played. 11 questions, answers and source links matched.");
  await page.selectOption("#languages", "ta");
  enteringKeypad = true;
  await page.click("#desk-switch");
  await page.click("#catalog-keypad");
  const keypad = page.frameLocator("#workspace-frame");
  await keypad.locator('#pad [aria-checked="true"]').waitFor();
  assert.equal(await keypad.locator("#lcd-language").textContent(), "Tamil");
  assert.equal(page.url(), new URL("/#keypad/ta", base).href);
  await page.click("#workspace-home");
  await page.waitForSelector("#workspace-frame", { state: "hidden" });
  await page.waitForSelector("#hear:enabled");
  await page.setViewportSize({ width: 1280, height: 860 });
  for (const link of await page.locator(".keys-grid a").all()) {
    const name = await link.locator("h3").textContent();
    await link.click();
    const frame = page.locator("#workspace-frame");
    await frame.waitFor();
    await frame.contentFrame().locator("h1:visible, main:visible, form:visible").first().waitFor();
    assert.ok((await page.textContent("#workspace-title")).length > 2, name + " has no title");
    if (name === "Trains") await keypad.locator("dialog[open]").waitFor();
    await page.click("#workspace-home");
    await page.waitForSelector("#workspace-frame", { state: "hidden" });
  }
  console.log("All 12 tools opened inside the site and led back home.");
  assert.deepEqual(errors, []);
  console.log("Menu, language switching, keypad handoff and return home passed.");
} finally {
  await browser.close();
}
