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
      (u.pathname.startsWith("/api/") && u.pathname !== "/api/info")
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
    const overflow = await page.evaluate(() => {
      const sheet = document.getElementById("demo");
      return Math.max(
        document.documentElement.scrollWidth - innerWidth,
        sheet.open ? sheet.scrollWidth - sheet.clientWidth : 0,
      );
    });
    assert.ok(overflow <= 1, width + "px viewport overflows by " + overflow);
  };
  await page.goto(base.href);
  await page.waitForSelector("#hear:enabled");
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator("#languages [data-index]").count(), 11);
  assert.equal(await page.locator("#language-list button").count(), 11);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    await layout(width);
    await page.click("#all");
    await layout(width);
    await page.keyboard.press("Escape");
    await page.waitForSelector("#demo", { state: "hidden" });
    await page.click("#hear");
    await layout(width);
    await page.keyboard.press("Escape");
    await page.waitForSelector("#demo", { state: "hidden" });
  }
  console.log("Home, language picker and saved reply fit " + widths.length + " viewport widths.");
  await page.setViewportSize({ width: 320, height: 664 });
  for (const [i, item] of examples.entries()) {
    await page.click('#languages [data-index="' + i + '"]');
    assert.equal(await page.textContent("#chosen"), item.language);
    assert.ok(
      await page.$eval(
        "#hello",
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 && el.clientHeight < parseFloat(getComputedStyle(el).lineHeight) * 1.2,
      ),
      "greeting overflow in " + item.language,
    );
    await page.click("#play-key");
    await page.waitForFunction((id) => {
      const a = document.getElementById("audio");
      return a.currentSrc.endsWith("/" + id + ".mp3") && a.readyState >= 2 && a.currentTime > 0;
    }, item.id);
    assert.equal(await page.textContent("#asked"), item.says);
    assert.equal(await page.textContent("#reply"), item.spoken);
    assert.equal(await page.getAttribute("#source", "href"), item.url);
    assert.equal(new URL(item.url).protocol, "https:");
    assert.equal(await page.getAttribute("#use-language", "href"), "/keypad.html?lang=" + item.id);
    await layout(320);
    if (item.id !== "en") {
      await page.click("#toggle-translation");
      assert.equal(await page.textContent("#reply"), item.answer);
      await layout(320);
      await page.click("#toggle-translation");
      assert.equal(await page.textContent("#reply"), item.spoken);
    } else assert.ok(await page.isHidden("#toggle-translation"));
    await page.click("[data-close]");
  }
  console.log("11 audio files played, 11 source links and replies matched, 10 translations toggled.");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click("#menu-toggle");
  assert.ok(await page.isVisible("#menu"));
  await page.click('#menu a[href="#examples"]');
  assert.ok(await page.isHidden("#menu"));
  await page.click(".railway");
  assert.equal(await page.textContent("#current"), "Telugu");
  await page.click("#another");
  assert.equal(await page.textContent("#current"), "Tamil");
  await page.click("#change-language");
  await page.locator("#language-list button").nth(3).click();
  assert.equal(await page.textContent("#current"), "Kannada");
  await page.mouse.click(2, 2);
  await page.waitForSelector("#demo", { state: "hidden" });
  await page.click(".rain");
  assert.equal(await page.textContent("#current"), "Tamil");
  enteringKeypad = true;
  await page.click("#use-language");
  await page.waitForSelector("#demo", { state: "hidden" });
  const keypad = page.frameLocator("#workspace-frame");
  await keypad.locator('#pad [aria-checked="true"]').waitFor();
  assert.equal(await keypad.locator("#lcd-language").textContent(), "Tamil");
  assert.equal(page.url(), new URL("/#keypad/ta", base).href);
  await page.click("#workspace-home");
  await page.waitForSelector("#workspace-frame", { state: "hidden" });
  await page.waitForSelector("#hear:enabled");
  assert.deepEqual(errors, []);
  console.log("Mobile menu, cards, language switching, keypad handoff and return home passed.");
} finally {
  await browser.close();
}
