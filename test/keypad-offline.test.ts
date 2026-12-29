import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { LANGUAGES } from "../src/config.ts";

const origin = "http://localhost:8873";

test("the phone keeps its eleven keys when the server is away or sends no languages", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  for (const answer of ["nothing", "no languages", "incomplete"] as const) {
    const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 390, height: 900 } });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.routeWebSocket("**/*", (socket) => {
      errors.push("Unexpected connection " + new URL(socket.url()).pathname);
      void socket.close();
    });
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/api/info") {
        if (answer === "nothing") return route.abort();
        if (answer === "incomplete") return route.fulfill({ json: { ready: true, languages: [null], sites: [] } });
        return route.fulfill({ json: { ready: false, languages: [], sites: [] } });
      }
      const path = fileURLToPath(new URL("../public" + url.pathname, import.meta.url));
      return url.origin === origin && existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404 });
    });
    const open = async (query: string, id: string) => {
      await page.goto(origin + "/keypad.html" + query);
      await page.locator("#retry-info:enabled").waitFor();
      const selected = page.locator('#pad [aria-checked="true"]');
      await selected.waitFor();
      assert.equal(await selected.getAttribute("data-id"), id);
      assert.equal(await page.textContent("#lcd-state"), "Disconnected");
      assert.equal(await page.textContent("#line-state"), "Offline");
      for (const selector of ["#call", "#letter-open", "#test-ring", "#typing button"]) {
        assert.ok(await page.isDisabled(selector), selector);
      }
    };
    await open("", "hi");
    const keys = page.locator("#pad [role=radio]");
    assert.equal(await keys.count(), 11);
    assert.equal((await page.locator("#pad b").allInnerTexts()).join(""), "123456789*0#");
    await page.locator("#pad [data-id=te]").click();
    assert.equal(await page.locator("#pad [data-id=te]").getAttribute("aria-checked"), "true");
    assert.equal(await page.textContent("#lcd-language"), "Telugu");
    // Every name fits on its key.
    const tight = await page
      .locator("#pad button")
      .evaluateAll((list) => list.filter((key) => key.scrollWidth > key.clientWidth + 1).map((key) => key.textContent));
    assert.deepEqual(tight, []);
    await page.evaluate(() =>
      localStorage.setItem("trunk-call-preferences-v1", JSON.stringify({ consent: true, language: "mr" })),
    );
    await open("?lang=invalid", "mr");
    if (answer === "nothing") {
      for (const { id } of LANGUAGES) await open("?lang=" + id, id);
      await page.locator('#pad [data-id="ml"]').click();
      await page.evaluate(() => document.fonts.ready);
      for (const width of [320, 390, 768, 1280, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        const clipped = await page
          .locator(".lcd-top, .lcd-top span, #retry-info, #pad button")
          .evaluateAll((list) => list.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
        assert.deepEqual(clipped, [], "Keypad controls at " + width + "px");
      }
    }
    await open("?lang=te&sample=train#tasks", "te");
    assert.match(await page.innerText("#demo-detail"), /Godavari Express/);
    const ask = page.locator("#asks button").first();
    await ask.click();
    assert.equal(await page.inputValue("#say"), await ask.innerText());
    assert.ok(await page.isDisabled("#typing button"));
    await page.evaluate(() =>
      document.dispatchEvent(new CustomEvent("keypadroute", { detail: { lang: "en", train: false } })),
    );
    assert.equal(await page.textContent("#lcd-language"), "English");
    assert.doesNotMatch(await page.innerText("#demo-detail"), /Godavari Express/);
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test("a static preview can play a dated example in all eleven languages without a live call", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 320, height: 700 } });
  page.setDefaultTimeout(6000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.routeWebSocket("**/*", (socket) => {
    errors.push("Unexpected connection");
    void socket.close();
  });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() !== "GET" || url.origin !== origin) {
      errors.push("Unexpected request to " + url.pathname);
      return route.abort();
    }
    const path = fileURLToPath(new URL("../public" + url.pathname, import.meta.url));
    return existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404 });
  });
  await page.goto(origin + "/keypad.html#draft=Test");
  await page.locator("#sample-open").waitFor();
  assert.match(await page.innerText("#lcd-text"), /Live service unavailable/);
  for (const { id, english } of LANGUAGES) {
    await page.locator('#pad [data-id="' + id + '"]').click();
    assert.ok((await page.innerText("#sample-open")).includes(english));
    await page.click("#sample-open");
    await page.locator("#sample-source:not(:empty)").waitFor();
    assert.match(await page.innerText("#sample-date"), /For practice only/);
    assert.equal(await page.getAttribute("#sample-question", "lang"), id === "od" ? "or" : id);
    assert.ok(await page.innerText("#sample-answer"));
    assert.equal(await page.getAttribute("#sample-player", "src"), "/samples/" + id + ".mp3");
    await page.waitForFunction(() => (document.querySelector("audio")?.currentTime ?? 0) > 0);
    await page.keyboard.press("Escape");
    await page.locator("#sample-player[src]").waitFor({ state: "detached" });
    assert.ok(await page.isDisabled("#call"));
    assert.equal(await page.inputValue("#say"), "Test");
  }
  assert.deepEqual(errors, []);
});

test("retrying keypad settings keeps the draft, opens one standby line and never places a call", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  for (const trigger of ["timer", "online", "button", "route"] as const) {
    const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 360, height: 760 } });
    const errors: string[] = [];
    const sockets: string[] = [];
    const sent: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.routeWebSocket("**/*", (socket) => {
      sockets.push(new URL(socket.url()).pathname);
      socket.onMessage((raw) => sent.push(typeof raw === "string" ? JSON.parse(raw).type : "audio"));
    });
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    let requests = 0;
    const gate = Promise.withResolvers<void>();
    const guest = trigger === "online";
    const paused = trigger === "route";
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (route.request().method() !== "GET" || url.origin !== origin) {
        errors.push("Unexpected request to " + url.pathname);
        return route.abort();
      }
      if (url.pathname === "/api/info") {
        if (++requests === 1) return route.fulfill({ status: 503 });
        await gate.promise;
        return route.fulfill({
          json: {
            ready: !guest,
            inviteRequired: guest,
            dailyLimitReached: paused,
            languages: LANGUAGES,
            sites: [{ name: "Example" }],
          },
        });
      }
      const path = fileURLToPath(new URL("../public" + url.pathname, import.meta.url));
      return existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404 });
    });
    await page.goto(origin + "/keypad.html?lang=te#draft=Train");
    await page.locator("#retry-info:enabled").waitFor();
    assert.equal(await page.inputValue("#say"), "Train");
    await page.fill("#say", "My unsent draft");
    const reopen = () =>
      page.evaluate(() =>
        document.dispatchEvent(new CustomEvent("keypadroute", { detail: { lang: "ta", train: false } })),
      );
    const online = () => page.evaluate(() => window.dispatchEvent(new Event("online")));
    if (trigger === "timer") await page.clock.fastForward(2100);
    else if (trigger === "online") await online();
    else if (trigger === "button") await page.click("#retry-info");
    else await reopen();
    await page.locator("#retry-info:disabled").waitFor();
    await online();
    await reopen();
    gate.resolve();
    await page.locator("#test-ring:enabled").waitFor();
    await page.clock.fastForward(60000);
    assert.equal(requests, 2);
    assert.deepEqual(sockets, ["/line"]);
    assert.deepEqual(sent, ["hello"]);
    assert.equal(await page.textContent("#line-state"), "Callbacks on");
    assert.equal(await page.textContent("#lcd-state"), guest ? "Preview" : paused ? "Daily limit" : "Ready");
    assert.equal(await page.textContent("#lcd-language"), "Tamil");
    assert.equal(await page.inputValue("#say"), "My unsent draft");
    assert.ok(await page.isHidden("#retry-info"));
    assert.equal(await page.isVisible("#sample-open"), paused);
    assert.equal(await page.isDisabled("#letter-open"), guest || paused);
    assert.equal(await page.isDisabled("#typing button"), guest || paused);
    assert.match((await page.textContent("#sites")) ?? "", /Example/);
    assert.deepEqual(errors, []);
    await page.close();
  }
});
