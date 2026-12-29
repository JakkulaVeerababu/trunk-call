import assert from "node:assert/strict";
import { access } from "node:fs/promises";
import { test } from "node:test";
import { chromium } from "playwright";

test("Connect practice runs from disk, with private handoffs and no service access", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (req) => errors.push(req.url()));
  await page.route(/^https?:/, (route) => {
    errors.push(route.request().url());
    return route.abort();
  });
  await page.routeWebSocket("**/*", (socket) => {
    errors.push("Unexpected socket");
    void socket.close();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      get() {
        throw Error("Unexpected media access");
      },
    });
  });
  const url = new URL("../public/connect.html", import.meta.url);
  await page.goto(url.href);
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator("input, textarea, form, [contenteditable]").count(), 0);
  const home = await page.getByRole("link", { name: "Trunk Call" }).evaluate((a: HTMLAnchorElement) => a.href);
  assert.equal(home, new URL("index.html", url).href);
  await access(new URL(home));
  assert.match(await page.innerText("#locked"), /recipient must allow the sender/);
  assert.match(await page.innerText("#intro"), /No real calls/);
  assert.match(await page.innerText("ol"), /single-use Connect codes[\s\S]*Open Connect[\s\S]*History[\s\S]*Inbox/);
  const words = () => page.textContent("#words");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const layout = async () => {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 0, "page overflowed by " + overflow + "px");
  };
  const advance = async (expected: string) => {
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").innerText(), expected);
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(":focus").getAttribute("id"), "scene");
    await layout();
  };
  assert.match((await words())!, /Call Mom and tell her I’ll come home late/);
  await layout();
  // Home, three languages and the switch for dark and light come first.
  for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
  await advance("Open Connect");
  const code = "Use a sample code",
    history = "Use a sample code & check History";
  await advance(code);
  const readback = await words();
  assert.equal(readback, "“I’ll come home late.”");
  await advance("Confirm message");
  assert.equal(await words(), "");
  await advance("Answer as Mom");
  assert.equal(await words(), "");
  await advance(code);
  assert.equal(await words(), readback);
  await advance("Reply as Mom");
  const reply = await words();
  assert.match(reply!, /keep dinner warm/);
  await advance("Confirm reply");
  assert.equal(await words(), "");
  await advance(history);
  assert.equal(await words(), "");
  await advance("Open Inbox");
  assert.equal(await words(), reply);
  await advance("Replay reply");
  assert.match(await page.innerText("#hint"), /Replay · 1/);
  assert.equal(await words(), reply);
  await click("Start over");

  const compose = async () => {
    await click("Open Connect");
    await click(code);
  };
  await compose();
  await click("Cancel");
  assert.match(await page.innerText("#hint"), /Nothing was sent/);
  await click("Start over");
  await compose();
  await click("Confirm message");
  await click("No answer");
  assert.equal(await words(), "");
  assert.match(await page.innerText("#hint"), /wasn’t delivered/);
  await click("Call back for Inbox");
  assert.equal(await words(), "");
  await click(code);
  assert.equal(await words(), readback);
  await click("No reply");
  await click(history);
  assert.match(await page.innerText("#scene"), /Delivered, no reply/);
  assert.equal(await words(), "");
  for (const [choice, result] of [
    ["Someone else answered", "Identity unverified."],
    ["Opt out", "Mom opted out."],
  ] as const) {
    await click("Start over");
    await compose();
    await click("Confirm message");
    await click("Answer as Mom");
    await click(choice);
    assert.equal(await words(), "");
    assert.equal(await page.innerText("#scene"), result);
    assert.match(await page.innerText("#hint"), /No message was played/);
  }
  await click("Start over");
  await compose();
  await click("తెలుగు");
  assert.match((await words())!, /ఇంటికి/);
  await click("हिन्दी");
  assert.match((await words())!, /घर आने/);
  await click("English");
  assert.equal(await words(), readback);

  for (const lang of ["te", "hi"]) {
    await page.goto(url.href + "?lang=" + lang);
    assert.equal(await page.locator("html").getAttribute("lang"), lang + "-IN");
    const localScript = lang === "te" ? /[\u0c00-\u0c7f]/u : /[\u0900-\u097f]/u;
    for (const selector of ["h1", "#locked", "li", "#intro", "#scene", "#words"]) {
      for (const line of await page.locator(selector).allInnerTexts()) assert.match(line, localScript);
    }
    for (const width of [1280, 870, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 740 });
      await layout();
    }
    for (let i = 0; i < 10; i++) {
      await page.locator("#actions button").first().click();
      assert.match(await page.innerText("#scene"), localScript);
      assert.match(await page.innerText("#hint"), localScript);
      await layout();
    }
    assert.equal(await page.getAttribute("#practice", "data-role"), "inbox");
    assert.match((await words())!, lang === "te" ? /భోజనం/ : /खाना/);
  }
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  assert.deepEqual(errors, []);
});
