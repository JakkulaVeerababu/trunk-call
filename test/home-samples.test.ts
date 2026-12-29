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
    assert.equal(await page.locator("#calls li, #languages button").count(), 0);
    for (const id of ["wheel-back", "wheel-next", "play-key", "next-key", "clear-key"])
      assert.ok(await page.isDisabled("#" + id), id);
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
  const select = (id: string) => page.locator('#languages [data-index="' + ids.indexOf(id) + '"]').press("Enter");
  const check = async (id: string) => {
    const item = examples.find((row) => row.id === id)!;
    assert.equal(await page.textContent("#chosen"), item.language);
    assert.equal(await page.textContent("#card-ask"), item.says);
    assert.equal(await page.getAttribute("#calls li.front", "data-sample"), id);
    assert.equal(await page.getAttribute('#languages [aria-pressed="true"]', "data-index"), String(ids.indexOf(id)));
    assert.equal(await page.getAttribute("#go-live", "href"), "/keypad.html?lang=" + id);
  };
  await check("te");
  await page.click("#wheel-next");
  await check("ta");
  await page.locator('#languages [data-index="1"]').press("Enter");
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

test("the four saved call panels stay separate and scroll within the phone page", async (t) => {
  const { page, errors } = await home(t);
  await page.goto(origin);
  await page.waitForSelector("#hear:enabled");
  for (const width of [320, 390, 820]) {
    await page.setViewportSize({ width, height: 780 });
    await page.locator('#languages [data-index="4"]').press("Enter");
    const geometry = await page.evaluate(async () => {
      await document.fonts.ready;
      const panels = [...document.querySelectorAll(".cards .card")].map((card) => card.getBoundingClientRect());
      return {
        count: panels.length,
        separate: panels.every((panel, i) => panel.width > 0 && (!i || panel.left >= panels[i - 1]!.right)),
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    assert.deepEqual(geometry, { count: 4, separate: true, overflow: false });
  }
  assert.deepEqual(errors, []);
});
