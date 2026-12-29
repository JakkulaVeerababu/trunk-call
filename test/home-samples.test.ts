import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const origin = "http://localhost:8875";
const manifest = JSON.parse(await readFile(new URL("../public/samples/index.json", import.meta.url), "utf8"));
const examples: { id: string; language: string; says: string }[] = manifest.examples;
const ids = ["hi", "te", "ta", "kn", "ml", "mr", "gu", "bn", "pa", "od", "en"];

async function home(t: TestContext) {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({
    serviceWorkers: "block",
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  page.setDefaultTimeout(10_000);
  const errors: string[] = [];
  const media: string[] = [];
  const fixture = { examples, failAudio: false };
  page.on("pageerror", (error) => errors.push(error.message));
  await page.routeWebSocket("**/*", (socket) => {
    errors.push("Unexpected call");
    void socket.close();
  });
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "GET" && url.origin === origin) {
      if (url.pathname === "/api/info") return route.fulfill({ json: { ready: false } });
      if (url.pathname === "/samples/index.json") return route.fulfill({ json: { examples: fixture.examples } });
      if (url.pathname.endsWith(".mp3")) {
        media.push(url.pathname);
        if (fixture.failAudio) return route.fulfill({ status: 503, body: "" });
      }
      const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      if (/^(?:[\w-]+\/)*[\w-]+\.(?:html|js|css|json|svg|woff2|webp|mp3)$/.test(file))
        return route.fulfill({ path: fileURLToPath(new URL("../public/" + file, import.meta.url)) });
    }
    errors.push("Unexpected request " + url.pathname);
    return route.abort();
  });
  return { page, errors, media, fixture };
}

test("missing or invalid saved calls leave the live link usable and recover on reload", async (t) => {
  const { page, errors, media, fixture } = await home(t);
  const first = examples[0]!;
  for (const invalid of [
    [],
    [{ ...first, url: "not a URL" }, ...examples.slice(1)],
    [{ ...first, url: "http://example.org/" }, ...examples.slice(1)],
    [{ ...first, id: "unknown" }, ...examples.slice(1)],
    [examples[1]!, ...examples.slice(1)],
    [{ ...first, says: " " }, ...examples.slice(1)],
  ]) {
    fixture.examples = invalid;
    await page.goto(origin);
    await page.locator("#calls:not([aria-busy])").waitFor({ state: "attached" });
    assert.ok(await page.isDisabled("#hear"));
    assert.ok(await page.isVisible("#offline"));
    assert.match(await page.innerText("#offline"), /did not load.*reload/i);
    assert.equal(await page.locator("#calls li, #languages option, .voice-card").count(), 0);
    for (const id of ["wheel-back", "wheel-next", "languages"]) assert.ok(await page.isDisabled("#" + id), id);
    assert.equal(await page.getAttribute("#go-live", "href"), "/keypad.html?lang=te");
    await page.locator("#go-live").click({ trial: true });
  }
  fixture.examples = examples;
  await page.reload();
  await page.locator("#hear:enabled").waitFor();
  assert.equal(await page.textContent("#chosen"), "Telugu");
  assert.ok(await page.isHidden("#offline"));
  assert.ok(await page.isEnabled("#wheel-next"));
  assert.equal(media.length, 0);
  assert.deepEqual(errors, []);
});

test("reordered samples stay aligned with the keys, wheel, live link and playback", async (t) => {
  const { page, errors, media, fixture } = await home(t);
  fixture.examples = examples.toReversed();
  await page.goto(origin);
  await page.locator("#hear:enabled").waitFor();
  const select = (id: string) => page.selectOption("#languages", id);
  const check = async (id: string) => {
    const item = examples.find((row) => row.id === id)!;
    assert.equal(await page.textContent("#chosen"), item.language);
    assert.equal(await page.textContent(`[data-language="${id}"] b`), item.says);
    assert.equal(await page.getAttribute("#calls li.front", "data-sample"), id);
    assert.equal(await page.inputValue("#languages"), id);
    assert.equal(await page.getAttribute("#go-live", "href"), "/keypad.html?lang=" + id);
  };
  await check("te");
  await page.click("#wheel-next");
  await check("ta");
  await select("te");
  await check("te");
  for (const id of ids) {
    await select(id);
    await check(id);
  }
  assert.equal(media.length, 0);
  fixture.failAudio = true;
  await select("ta");
  await page.click("#hear");
  await page.locator("#line-copy").filter({ hasText: /retry/i }).waitFor();
  assert.ok(media.includes("/samples/ta.mp3"));
  fixture.failAudio = false;
  await select("te");
  await page.click("#hear");
  await page.waitForFunction(() => {
    const player = document.querySelector<HTMLAudioElement>("#audio")!;
    return !player.paused && player.currentSrc.endsWith("/samples/te.mp3");
  });
  await select("hi");
  assert.equal(await page.getAttribute("#audio", "src"), null);
  await check("hi");
  assert.deepEqual(errors, []);
});

test("every voice card shows the native question and context, including on a narrow page", async (t) => {
  const { page, errors } = await home(t);
  await page.goto(origin);
  await page.waitForSelector("#hear:enabled");
  for (const width of [280, 320, 390, 820, 1280, 1920]) {
    await page.setViewportSize({ width, height: 780 });
    await page.evaluate(() => document.fonts.ready);
    for (const { id, language, says } of examples) {
      await page.selectOption("#languages", id);
      const card = page.locator('[data-language="' + id + '"]');
      assert.equal(await card.locator("b").textContent(), says);
      assert.ok((await card.locator(".voice-name").innerText()).includes(language));
      assert.ok((await card.locator(".voice-description").innerText()).length > 5);
      const fits = await card.evaluate(
        (c) =>
          c.scrollHeight <= c.clientHeight + 1 &&
          c.scrollWidth <= c.clientWidth + 1 &&
          document.querySelector("#hear")!.getBoundingClientRect().left >= 0 &&
          document.querySelector("#go-live")!.getBoundingClientRect().right <= innerWidth &&
          document.documentElement.scrollWidth <= innerWidth + 1,
      );
      assert.ok(fits, language + " at " + width);
    }
  }
  assert.deepEqual(errors, []);
});
