import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

test("a saved Telugu question plays its answer, supports keyboard replay and recovers without a live call", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({
    serviceWorkers: "block",
    reducedMotion: "reduce",
    viewport: { width: 320, height: 760 },
  });
  page.setDefaultTimeout(12_000);
  const errors: string[] = [];
  const origin = "http://localhost:8857";
  let failAnswer = false;
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket("**/*", (socket) => {
    errors.push("Unexpected socket");
    void socket.close();
  });
  // Serve only local files, including the real MP3s. Never request a live service.
  await page.route("**/*", (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (req.method() !== "GET" || url.origin !== origin) {
      errors.push("Unexpected request " + url.pathname);
      return route.abort();
    }
    if (url.pathname === "/api/info") return route.fulfill({ json: { ready: false } });
    if (failAnswer && url.pathname === "/samples/train-reply.mp3") return route.fulfill({ status: 503, body: "" });
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (!/^(?:[\w-]+\/)*[\w-]+\.(?:css|js|html|json|woff2|svg|mp3|webp)$/.test(file)) {
      errors.push("Unexpected resource " + url.pathname);
      return route.abort();
    }
    return route.fulfill({ path: fileURLToPath(new URL("../public/" + file, import.meta.url)) });
  });
  const audio = page.locator("#audio");
  const hear = page.locator("#hear");
  const playing = (file: string) =>
    page.waitForFunction((name) => {
      const a = document.querySelector<HTMLAudioElement>("#audio")!;
      return a.currentSrc.endsWith("/" + name + ".mp3") && !a.paused && a.currentTime > 0;
    }, file);
  const finish = () =>
    audio.evaluate((a: HTMLAudioElement) => {
      a.currentTime = a.duration - 0.12;
    });
  const quiet = () => page.waitForFunction(() => !document.querySelector("#audio")!.hasAttribute("src"));
  await page.goto(origin);
  await page.waitForSelector("#hear:enabled");
  const checkLinks = async (language: string) => {
    const target = "/keypad.html?lang=" + language;
    for (const selector of [".headrow .open", "#go-live", "#catalog-keypad"])
      assert.equal(await page.getAttribute(selector, "href"), target);
    assert.equal(await page.getAttribute(".try-row a", "href"), target + "#tasks");
  };
  await checkLinks("te");
  assert.match(await page.innerText(".intro p"), /confirm a callback/i);

  // Every language key fits on the phone, can be pressed and changes the links.
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 751, 1051, 1280]) {
    await page.setViewportSize({ width, height: 780 });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const problems = await page.evaluate(() => {
      const stage = document.querySelector(".stage")!.getBoundingClientRect();
      const keys = [...document.querySelectorAll<HTMLButtonElement>("#languages [data-index]")];
      const out = keys.length === 11 ? [] : ["keys " + keys.length];
      for (const key of keys) {
        const box = key.getBoundingClientRect();
        if (box.width < 40 || box.height < 24 || box.left < stage.left || box.bottom > stage.bottom)
          out.push(key.getAttribute("aria-label") + " " + Math.round(box.width) + "x" + Math.round(box.height));
      }
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push("too wide");
      return out;
    });
    assert.deepEqual(problems, [], "Phone keys at " + width);
  }
  await page.setViewportSize({ width: 320, height: 760 });

  // Twelve tools sit on twelve keys, and a keyboard digit finds its key.
  const tools = page.locator(".keys-grid a");
  assert.equal(await tools.count(), 12);
  assert.deepEqual(
    await tools.evaluateAll((links) => links.map((a) => (a as HTMLElement).dataset.digit).join("")),
    "123456789*0#",
  );
  await page.locator(".keys-grid").scrollIntoViewIfNeeded();
  await page.waitForFunction(
    () => document.querySelector(".keys-grid")!.getBoundingClientRect().top < innerHeight * 0.6,
  );
  await page.waitForTimeout(150);
  await page.keyboard.press("5");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("href")), "/decision.html");

  // The question, then the saved spoken answer. The phone and the caption follow.
  await hear.press("Enter");
  await playing("te");
  assert.match(await page.innerText("#caption-words"), /గోదావరి/);
  assert.equal(await page.innerText("#listen-label"), "Stop");
  await finish();
  await playing("train-reply");
  assert.match(await page.innerText("#caption-words"), /17:20/);
  assert.match(await page.innerText("#hello"), /5:20/);
  await hear.press("Space");
  await quiet();
  assert.equal(await page.innerText("#listen-label"), "Hear a call");
  assert.equal(await page.innerText("#hello"), "నమస్తే!");

  // One player for the page: a card on the wheel stops the hero, opens its answer and can be stopped again.
  await hear.press("Enter");
  await playing("te");
  const rows = page.locator("#calls > li");
  assert.equal(await rows.count(), 11);
  assert.equal(await page.locator("#calls > .front").getAttribute("data-sample"), "te");
  assert.equal(await page.locator("#calls > li:not([inert])").count(), 1);
  const tamil = page.locator('[data-sample="ta"]');
  await page.locator("#wheel-next").click();
  await quiet();
  assert.equal(await page.locator("#calls > .front").getAttribute("data-sample"), "ta");
  assert.equal(await page.innerText("#chosen"), "Tamil");
  await checkLinks("ta");
  await tamil.locator(".ask").click();
  await playing("ta");
  assert.equal(await page.innerText("#listen-label"), "Hear Tamil");
  assert.equal(await tamil.locator(".ask").getAttribute("aria-expanded"), "true");
  await tamil.locator(".said").waitFor();
  assert.match(await tamil.locator(".said").innerText(), /மழை/);
  await tamil.locator(".ask").press("Enter");
  await quiet();

  // A lost sound file leaves the written answer and a way to retry.
  failAnswer = true;
  const telugu = page.locator('[data-sample="te"]');
  await page.locator("#wheel-back").click();
  await page.waitForTimeout(100);
  await telugu.locator(".ask").click();
  await playing("te");
  await finish();
  await telugu.locator(".problem").waitFor();
  assert.match(await telugu.locator(".said").innerText(), /గోదావరి/);
  failAnswer = false;
  // The open answer never covers the key that stops or repeats it.
  await telugu.locator(".ask i").click();
  await playing("te");
  assert.ok(await telugu.locator(".problem").isHidden());
  await finish();
  await playing("train-reply");
  await telugu.locator(".ask i").click();
  await quiet();

  // Keys choose a language, the red key returns to Telugu, and a saved preference wins.
  await page.locator('#languages [aria-label="Hindi"]').click();
  await checkLinks("hi");
  assert.equal(await page.innerText("#listen-label"), "Hear Hindi");
  await page.locator("#play-key").click();
  await playing("hi");
  await page.locator("#clear-key").click();
  await quiet();
  await page.locator("#clear-key").click();
  await checkLinks("te");
  await page.evaluate(() =>
    localStorage.setItem("trunk-call-preferences-v1", JSON.stringify({ consent: true, language: "kn" })),
  );
  await page.reload();
  await page.waitForSelector("#hear:enabled");
  await checkLinks("kn");
  assert.equal(await page.innerText("#chosen"), "Kannada");
  assert.deepEqual(errors, []);
});
