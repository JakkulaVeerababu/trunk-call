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
    if (!/^(?:[\w-]+\/)*[\w-]+\.(?:css|js|html|json|woff2|svg|mp3|jpg)$/.test(file)) {
      errors.push("Unexpected resource " + url.pathname);
      return route.abort();
    }
    return route.fulfill({ path: fileURLToPath(new URL("../public/" + file, import.meta.url)) });
  });
  const audio = page.locator("#audio");
  const control = page.locator("#listen-toggle");
  const playing = (file: string) =>
    page.waitForFunction((name) => {
      const a = document.querySelector<HTMLAudioElement>("#audio")!;
      return a.currentSrc.endsWith("/" + name + ".mp3") && !a.paused && a.currentTime > 0;
    }, file);
  const finish = () =>
    audio.evaluate((a: HTMLAudioElement) => {
      a.currentTime = a.duration - 0.12;
    });
  await page.goto(origin);
  const checkLinks = async (language: string) => {
    const target = "/keypad.html?lang=" + language;
    for (const selector of [".headrow .open", "#go-live", "#use-language"])
      assert.equal(await page.getAttribute(selector, "href"), target);
    assert.equal(await page.getAttribute(".try-row a", "href"), target + "#tasks");
  };
  await page.waitForSelector("#hear:enabled");
  await checkLinks("te");
  const toggle = page.locator("#menu-toggle");
  await toggle.press("Enter");
  assert.equal(await page.locator("#menu a:focus").getAttribute("href"), "#examples");
  await page.keyboard.press("Escape");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  assert.ok(await toggle.evaluate((el) => el === document.activeElement));
  await toggle.press("Space");
  await page.locator("#menu a").last().press("Tab");
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 751, 1051, 1280]) {
    await page.setViewportSize({ width, height: 780 });
    const fits = await page.evaluate(() => {
      const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLButtonElement>("#languages [data-index]")].every((button) => {
        button.click();
        const chooser = box("#choose");
        return (
          chooser.width >= 44 &&
          chooser.right <= box(".listen").right + 1 &&
          box(".film").right <= innerWidth &&
          box(".headrow .open").height < 55 &&
          document.documentElement.scrollWidth <= innerWidth + 1
        );
      });
    });
    assert.ok(fits, "Language and keypad controls must fit at " + width);
  }
  await page.setViewportSize({ width: 320, height: 760 });
  await page.locator("#clear-key").click();
  await page.locator("#choose").click();
  assert.equal(await page.locator('#language-list [aria-current="true"] span').innerText(), "Telugu");
  await page.keyboard.press("Escape");
  assert.match(await page.innerText(".intro p"), /confirm a callback/i);
  await page.locator("#hear").press("Enter");
  await playing("te");
  assert.match(await page.innerText("#audio-stage"), /1 of 2/);
  await finish();
  await playing("train-reply");
  assert.match(await page.innerText("#audio-stage"), /2 of 2/);
  await control.press("Space");
  assert.ok(await audio.evaluate((a: HTMLAudioElement) => a.paused));
  await page.locator("#scrub").press("Home");
  await control.press("Enter");
  await playing("train-reply");
  await finish();
  await page.waitForSelector('[aria-label="Replay call"]');
  await control.press("Enter");
  await playing("te");
  await page.locator("#another").click();
  await playing("ta");
  assert.match(await page.innerText("#audio-stage"), /Written reply/);
  await finish();
  await page.waitForSelector('[aria-label="Replay question"]');
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#audio")!.hasAttribute("src"));
  failAnswer = true;
  await page.locator(".railway").click();
  await playing("te");
  await finish();
  await page.locator("#audio-error").waitFor();
  assert.match(await page.innerText("#reply"), /గోదావరి/);
  failAnswer = false;
  await control.press("Enter");
  await playing("train-reply");
  assert.ok(await page.isHidden("#audio-error"));
  await page.locator("#change-language").click();
  assert.ok(await audio.evaluate((a: HTMLAudioElement) => a.paused && !a.hasAttribute("src")));
  await page.locator("#language-list button").first().click();
  await playing("hi");
  await checkLinks("hi");
  assert.ok(await page.locator("#demo").evaluate((d) => d.clientWidth >= d.scrollWidth - 1));
  await page.evaluate(() =>
    localStorage.setItem("trunk-call-preferences-v1", JSON.stringify({ consent: true, language: "kn" })),
  );
  await page.reload();
  await page.waitForSelector("#hear:enabled");
  await checkLinks("kn");
  assert.equal(await page.innerText("#chosen"), "Kannada");
  assert.deepEqual(errors, []);
});
