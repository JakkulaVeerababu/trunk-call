import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium, type WebSocketRoute } from "playwright";
import { LANGUAGES } from "../src/config.ts";
import { FarmCallback } from "../src/farm-callback.ts";
import { Keeper } from "../src/watch.ts";
import { inIndia } from "../src/when.ts";

const origin = "http://localhost:8866/";
// All traffic, audio and tasks stay in a new, isolated local browser context.
async function workspace(t: TestContext, hash = "", mockPickup = false) {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 360, height: 760 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(12000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const channels: WebSocketRoute[] = [];
  const pickups: string[] = [];
  const messages: { type: string; sample?: string; id?: string }[] = [];
  const watch = {
    id: "offline",
    kind: "reminder",
    language: "te",
    demo: true,
    about: "SECRET QUESTION",
    nextAt: Date.now() + 60000,
    checks: [],
    events: [],
    rings: 1,
  };
  await page.routeWebSocket("**/*", (socket) => {
    if (mockPickup && socket.url() === origin.replace("http:", "ws:") + "call?lang=te&hello=1") {
      socket.onMessage((raw) => {
        if (typeof raw !== "string") throw Error("Unexpected microphone");
        const message = JSON.parse(raw);
        if (message.pickup) {
          pickups.push(message.pickup);
          socket.send(JSON.stringify({ type: "ready", language: "te" }));
        } else if (message.type === "hangup") socket.send(JSON.stringify({ type: "ended", reason: "Ended" }));
        else if (message.type === "mic_resume") errors.push("Unrequested microphone");
      });
      return;
    }
    if (socket.url() !== origin.replace("http:", "ws:") + "line") {
      errors.push("Unexpected call");
      return void socket.close();
    }
    channels.push(socket);
    socket.onMessage((raw) => {
      if (typeof raw !== "string") throw Error("Unexpected voice traffic");
      const message = JSON.parse(raw);
      messages.push(message);
      if (message.type === "demo_reminder")
        socket.send(JSON.stringify({ type: "watches", watches: [{ ...watch, state: "waiting" }] }));
      if (message.type === "answer_demo") {
        socket.send(JSON.stringify({ type: "task_status", ok: true, message: "Demo opened" }));
        socket.send(
          JSON.stringify({
            type: "watches",
            watches: [
              {
                ...watch,
                state: "delivered",
                receipt: { scheduled: true, attempted: true, opened: true, acknowledged: false },
              },
            ],
          }),
        );
      }
    });
  });
  await page.route("**/*", (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (req.url().startsWith(origin) && req.method() === "GET") {
      if (url.pathname === "/api/info")
        return route.fulfill({ json: { ready: mockPickup, languages: LANGUAGES, sites: [] } });
      const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      if (/^(?:[\w-]+\/)*[\w.-]+\.(?:html|css|js|json|woff2|svg|mp3|jpg)$/.test(file))
        return route.fulfill({ path: fileURLToPath(new URL("../public/" + file, import.meta.url)) });
    }
    errors.push("Unexpected request " + url.pathname);
    return route.abort();
  });
  await page.goto(origin + hash);
  await page.waitForSelector("#hear:enabled", { state: "attached" });
  const tool = page.frameLocator("#workspace-frame");
  const ring = () => channels.at(-1)?.send(JSON.stringify({ type: "ring", ...watch, demo: !mockPickup }));
  const study = async () => {
    await page.click("#desk-switch");
    await page.click('#tool-menu [href="/field.html"]');
    await tool.locator("#study-setup summary").first().click();
    await tool.locator("#new-study").click();
    await tool.locator("html[data-unsaved-study]").waitFor();
  };
  return { page, tool, channels, errors, messages, ring, study, pickups };
}

test("a simulated live return call needs an explicit answer and ends before returning to the tool", async (t) => {
  const { page, tool, errors, ring, study, pickups } = await workspace(t, "#keypad/te", true);
  await tool.locator("#test-ring:enabled").waitFor();
  await study();
  ring();
  await page.waitForSelector("#callback-alert[open]");
  assert.deepEqual(pickups, []);
  await page.click("#callback-answer");
  const pad = page.frameLocator("#standby-keypad");
  await pad.locator("#mute:enabled").waitFor();
  assert.deepEqual(pickups, ["offline"]);
  await page.click("#callback-return");
  assert.ok(await page.isVisible("#keypad-panel:modal"));
  await pad.locator("#end").click();
  await pad.locator("#end:disabled").waitFor();
  await page.click("#callback-return");
  assert.ok(await tool.locator("html[data-unsaved-study]").isVisible());
  assert.deepEqual(errors, []);
});

test("one browser line follows a task to Home and a private study, then returns with a factual receipt", async (t) => {
  const { page, tool, channels, errors, messages, ring, study } = await workspace(t, "#keypad/te/train");
  await tool.locator("#test-ring").click();
  await tool.locator("#watches > li").waitFor();
  assert.equal(messages.find((m) => m.type === "demo_reminder")?.sample, "train");
  await page.click("#desk-switch");
  ring();
  await page.waitForSelector("#tool-menu", { state: "hidden" });
  await tool.locator("#end:enabled").click();
  await page.click("#workspace-home");
  ring();
  await page.waitForSelector("#callback-alert[open]");
  assert.doesNotMatch(await page.innerText("#callback-alert"), /SECRET/);
  await page.click("#callback-decline");
  await page.waitForSelector("#callback-alert", { state: "hidden" });
  assert.ok(!messages.some((m) => m.type === "answer_demo"));
  await study();
  const id = await tool.locator("#person").inputValue();
  ring();
  await page.click("#callback-answer");
  await page.waitForSelector("#keypad-panel:modal");
  const pad = page.frameLocator("#standby-keypad");
  await pad.locator("#watches [data-state=delivered]").waitFor();
  await pad.locator("#watches summary").first().click();
  const receipt = await pad.locator(".task-receipt").innerText();
  assert.match(receipt, /Scheduled → Ring attempted → Opened/);
  assert.doesNotMatch(receipt, /Acknowledged|Completed/);
  await page.click("#callback-return");
  assert.equal(await tool.locator("#person").inputValue(), id);
  await tool.locator("html[data-unsaved-study]").waitFor();
  assert.deepEqual(
    messages.filter((m) => m.type === "answer_demo"),
    [{ type: "answer_demo", id: "offline" }],
  );
  assert.equal(channels.length, 1);
  assert.deepEqual(errors, []);
});

test("a private study survives Home, Escape, tool switches and history until an explicit save or discard", async (t) => {
  const { page, tool, errors, study } = await workspace(t);
  await study();
  const guard = page.locator("#study-guard");
  await page.click("#workspace-home");
  await guard.waitFor();
  await page.click("#guard-stay");
  await tool.locator("#person").press("Escape");
  await guard.waitFor();
  await page.click("#guard-stay");
  await page.goBack();
  await guard.waitFor();
  assert.equal(page.url(), origin + "#field");
  await page.click("#guard-stay");
  await page.click("#desk-switch");
  await page.click("#catalog-keypad");
  await guard.waitFor();
  const download = page.waitForEvent("download");
  await page.click("#guard-save");
  assert.equal((await download).suggestedFilename(), "private-field-study.json");
  assert.equal(page.url(), origin + "#field");
  await page.click("#workspace-home");
  await page.waitForURL(origin);
  await study();
  await page.click("#desk-switch");
  await page.click("#catalog-keypad");
  await guard.waitFor();
  await page.click("#guard-leave");
  await page.waitForURL(/#keypad\/te$/);
  await tool.locator("#test-ring:enabled").waitFor();
  assert.deepEqual(errors, []);
});

test("a full reload on Home restores a pending browser callback without storing its contents", async (t) => {
  const { page, tool, channels, errors, ring } = await workspace(t, "#keypad/en");
  await tool.locator("#test-ring").click();
  await tool.locator("#watches > li").waitFor();
  await page.click("#workspace-home");
  assert.equal(await page.evaluate(() => sessionStorage.getItem("trunk.awaiting-ring")), "1");
  await page.reload();
  await page.frameLocator("#standby-keypad").locator("#test-ring:enabled").waitFor({ state: "attached" });
  assert.equal(channels.length, 2);
  ring();
  await page.click("#callback-answer");
  await page.frameLocator("#standby-keypad").locator("#watches [data-state=delivered]").waitFor();
  assert.equal(await page.evaluate(() => sessionStorage.getItem("trunk.awaiting-ring")), null);
  await page.click("#callback-return");
  await page.reload();
  assert.equal(channels.length, 2);
  assert.deepEqual(errors, []);
});

test("explicit keypad language follows click, keyboard, reload and Home without a duplicate line", async (t) => {
  const { page, tool, channels, errors } = await workspace(t, "#keypad/te");
  await tool.locator("#pad [data-id=hi]").click();
  await page.waitForURL(origin + "#keypad/hi");
  await page.reload();
  await tool.locator("#pad [data-id=hi][aria-checked=true]").waitFor();
  await tool.locator("#pad [data-id=hi]").press("ArrowRight");
  const id = await tool.locator("#pad [aria-checked=true]").getAttribute("data-id");
  assert.ok(id && id !== "hi");
  await page.waitForURL(origin + "#keypad/" + id);
  await page.click("#workspace-home");
  assert.equal(await page.getAttribute("#catalog-keypad", "href"), "/keypad.html?lang=" + id);
  await page.click(".headrow .open");
  await tool.locator('#pad [data-id="' + id + '"][aria-checked=true]').waitFor();
  assert.equal(channels.length, 2);
  assert.deepEqual(errors, []);
});

test("mandi planner drafts match the operator in all three languages without starting a call", async (t) => {
  const { tool, page, errors, messages } = await workspace(t, "#keypad/te", true);
  await page.setViewportSize({ width: 360, height: 780 });
  await tool.locator("#farm-watch-box > summary").click();
  await tool.locator("#farm-town").selectOption("Tirupati");
  await tool.locator("#farm-item").selectOption("Onion");
  const now = inIndia("2026-12-28", "10:00")!;
  for (const lang of ["te", "hi", "en"]) {
    await tool.locator("#pad [data-id=" + lang + "]").click();
    for (const time of ["", "7"]) {
      await tool.locator("#farm-when").selectOption(time);
      await tool.locator("#farm-watch button").click();
      const question = await tool.locator("#say").inputValue();
      const keeper = new Keeper({ file: null, now: () => now });
      await keeper.loaded;
      const flow = new FarmCallback(),
        owner = { kind: "browser" as const, id: "mock" };
      await flow.reply(question, lang, keeper, owner, now);
      assert.equal(keeper.of(owner).length, 0);
      const result = await flow.reply("yes", lang, keeper, owner, now);
      assert.ok(result?.saved, question);
      const plan = keeper.of(owner)[0]!.farm;
      assert.equal(plan?.item, "Onion");
      assert.equal(plan?.town, "Tirupati");
      assert.equal(plan?.mode, time ? "dry" : "monitor");
    }
  }
  assert.ok(await tool.locator("html").evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  assert.ok(messages.every((m) => m.type === "hello"));
  assert.deepEqual(errors, []);
});
