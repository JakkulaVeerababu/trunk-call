import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { decisionDemo } from "../src/decision-demo.ts";

test("the farmer demo uses isolated decisions, rings once, explains outcomes and never opens a live line", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({
    reducedMotion: "reduce",
    serviceWorkers: "block",
    viewport: { width: 320, height: 740 },
  });
  page.setDefaultTimeout(8000);
  const origin = "http://localhost:8859";
  const errors: string[] = [];
  let unavailable = false;
  page.on("pageerror", (error) => errors.push(error.message));
  await page.routeWebSocket("**/*", (socket) => {
    errors.push("Unexpected socket");
    void socket.close();
  });
  await page.route("**/*", (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.origin === origin && request.method() === "GET") {
      if (url.pathname === "/api/info") return route.fulfill({ json: { ready: false } });
      if (url.pathname === "/api/decision-demo") {
        if (unavailable) return route.fulfill({ status: 503, body: "" });
        return route.fulfill({ json: decisionDemo(url.searchParams) });
      }
      const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      if (/^(?:[\w-]+\/)*[\w-]+\.(?:js|css|json|woff2|html|svg|jpg)$/.test(file))
        return route.fulfill({ path: fileURLToPath(new URL("../public/" + file, import.meta.url)) });
    }
    errors.push("Unexpected request " + url.pathname);
    return route.abort();
  });

  // No microphone, network speech engine or audible output during tests.
  await page.addInitScript(() => {
    Object.defineProperty(window, "Audio", {
      value: class {
        private clip: string;
        constructor(src: string) {
          this.clip = src;
        }
        play() {
          if (document.body.dataset.broken) return Promise.reject(Error("No sound device"));
          document.body.dataset.voice = this.clip;
          return Promise.resolve();
        }
        pause() {
          delete document.body.dataset.voice;
        }
      },
    });
    Object.defineProperty(window, "AudioContext", {
      value: class {
        state = "running";
        resume() {
          return Promise.resolve();
        }
        createOscillator() {
          document.body.dataset.chimes = String(Number(document.body.dataset.chimes || 0) + 1);
          throw Error("No sound device");
        }
        close() {
          return Promise.resolve();
        }
      },
    });
  });
  await page.clock.install();
  await page.goto(origin + "/decision.html");
  const submit = page.locator("#decision-form [type=submit]"),
    next = page.locator("#decision-next");
  const reset = page.locator("#decision-reset"),
    input = page.locator("#decision-minimum");
  const state = (name: string) => page.locator('.decision-ticket[data-state="' + name + '"]').waitFor();
  const fits = async () =>
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll("#decision .decision-ticket>div>:not([hidden])")].every(
            (el) => el.scrollWidth <= el.clientWidth + 1,
          ),
      ),
    );
  await fits();
  await submit.click();
  await state("watching");
  await page.clock.fastForward(1750);
  assert.match(await page.innerText("#decision-log"), /₹270 extra.*₹230 short/);
  await page.clock.fastForward(4100);
  assert.match(await page.innerText("#decision-log"), /Try again/);
  await page.clock.fastForward(4100);
  await state("ring");
  assert.equal(await page.innerText("#decision-clock"), "08:30 AM IST");
  assert.equal(await page.getAttribute("body", "data-chimes"), "1");
  await next.click();
  await state("answer");
  assert.match(await page.innerText("#decision-caption"), /ఖర్చులు/);
  assert.match(await page.innerText("#decision-english"), /760 rupees/);
  assert.equal(await page.getAttribute("body", "data-voice"), "/samples/decision-te-met.mp3");
  await page.click("#decision-math summary");
  assert.match(await page.innerText("#decision-equation"), /₹15,260 − ₹14,500/);
  assert.match(await page.innerText("#decision-bid"), /at most ₹1,660/);
  await page.getByRole("button", { name: "₹2,200 fare" }).click();
  assert.match(await page.innerText("#decision-bid"), /Farm pickup pays ₹40 more/);
  await page.getByRole("button", { name: "Only 300 kg" }).click();
  assert.match(await page.innerText("#decision-bid"), /Farm pickup pays ₹104 more/);
  await fits();
  await next.click();
  assert.equal(await page.getAttribute("body", "data-voice"), null);
  await next.click();
  assert.equal(await page.getAttribute("body", "data-voice"), "/samples/decision-te-met.mp3");
  await page.selectOption("#decision-language", "hi");
  assert.equal(await page.getAttribute("body", "data-voice"), "/samples/decision-hi-met.mp3");
  await reset.click();
  assert.equal(await page.getAttribute("body", "data-voice"), null);

  await page.setViewportSize({ width: 1360, height: 860 });
  await page.click('[data-minimum="800"]');
  assert.equal(await page.innerText("#decision-amount"), "₹15,300");
  await submit.click();
  await next.click();
  await state("ring");
  assert.equal(await page.innerText("#decision-clock"), "09:45 AM IST");
  await next.click();
  assert.match(await page.innerText("#decision-state"), /₹40/);
  assert.match(await page.innerText("#decision-caption"), /लक्ष्य/);
  await fits();
  await reset.click();
  await page.selectOption("#decision-language", "en");
  await input.fill("270");
  await submit.click();
  await next.click();
  await next.click();
  assert.equal(await page.locator("#decision-log li").count(), 1);
  assert.match(await page.innerText("#decision-caption"), /270 rupees/);
  await reset.click();

  await page.evaluate(() => {
    document.body.dataset.broken = "1";
  });
  await page.check("#decision-unavailable");
  await submit.click();
  await next.click();
  await next.click();
  assert.match(await page.innerText("#decision-caption"), /could not verify/);
  assert.match(await page.innerText("#decision-audio-status"), /could not play/);
  assert.doesNotMatch(await page.innerText("#decision-log"), /₹/);
  assert.ok(await page.isHidden("#decision-math"));
  await reset.click();
  await submit.click();
  await state("watching");
  await reset.click();
  await page.clock.fastForward(30_000);
  assert.equal(await page.locator("#decision-log li").count(), 0);
  assert.equal(await page.getAttribute("body", "data-chimes"), "4");

  unavailable = true;
  await submit.click();
  await state("error");
  assert.match(await page.innerText("#decision-explain"), /Nothing was scheduled/);
  await reset.click();
  await input.fill("100000");
  await submit.click();
  assert.ok(await submit.isVisible());
  assert.deepEqual(errors, []);
});

test("every answer of the farmer demo has a saved voice in its own language", async () => {
  const captions = JSON.parse(await readFile(new URL("../public/samples/decision.json", import.meta.url), "utf8"));
  for (const lang of ["te", "hi", "en"])
    for (const clip of ["met", "early", "short", "unavailable"]) {
      assert.ok(captions[lang][clip], lang + " " + clip);
      assert.ok(
        (await stat(new URL("../public/samples/decision-" + lang + "-" + clip + ".mp3", import.meta.url))).size >
          10_000,
        lang + " " + clip,
      );
    }
});
