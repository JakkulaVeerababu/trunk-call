import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const origin = "http://localhost:8868";

async function home(
  t: { after: (f: () => unknown) => void },
  options: { calm?: boolean; width?: number; webgl?: boolean },
) {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH || undefined,
    args: ["--autoplay-policy=no-user-gesture-required"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: options.width ?? 1280, height: 800 },
    reducedMotion: options.calm ? "reduce" : "no-preference",
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(20_000);
  const errors: string[] = [];
  const frames = new Set<number>();
  page.on("pageerror", (error) => errors.push(error.message));
  if (options.webgl === false)
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
  await page.addInitScript(() => {
    const notes: number[] = [];
    Object.assign(window, { notes });
    const make = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      const tone = make.call(this);
      const start = tone.start.bind(tone);
      tone.start = (when?: number) => {
        notes.push(tone.frequency.value);
        start(when);
      };
      return tone;
    };
  });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== "GET") {
      errors.push("Unexpected request " + url.pathname);
      return route.abort();
    }
    if (url.pathname === "/api/info") return route.fulfill({ json: { ready: false } });
    const frame = /^\/handset\/film\/(\d+)\.webp$/.exec(url.pathname);
    if (frame) frames.add(Number(frame[1]));
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    return route.fulfill({ path: fileURLToPath(new URL("../public/" + file, import.meta.url)) });
  });
  await page.goto(origin);
  await page.waitForSelector("#hear:enabled");
  const roll = (part: number) =>
    page.evaluate((p) => {
      const box = document.querySelector(".film-track")!.getBoundingClientRect();
      scrollTo({ top: box.top + scrollY + p * (box.height - innerHeight), behavior: "instant" });
    }, part);
  return { page, errors, frames, roll };
}

test("scrolling turns the three steps into a film, forwards and backwards", async (t) => {
  const { page, errors, roll } = await home(t, {});
  if (!(await page.locator(".how.rolling").count())) return t.skip("This computer draws no WebGL");
  const act = (n: number) => page.locator('.how[data-act="' + n + '"]').waitFor();
  const words = page.locator(".film-lcd strong");
  await roll(0.3);
  await page.locator(".film-stage canvas.lit").waitFor();
  await act(0);
  assert.equal(await words.innerText(), "Listening");
  assert.match(await page.locator(".how li.on").innerText(), /^Ask/);
  await roll(0.65);
  await act(1);
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".film-lcd")!.style.opacity) < 0.05);
  assert.match(await page.locator(".how li.on").innerText(), /^Hang up/);
  await roll(1);
  await act(2);
  await page.waitForFunction(() => document.querySelector(".film-lcd strong")!.textContent === "5:20 PM");
  assert.match(await page.locator(".how li.on").innerText(), /may not come/);
  assert.equal(await page.locator(".how li.on").count(), 1);
  await roll(0.1);
  await act(0);
  assert.equal(await words.innerText(), "Listening");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.deepEqual(errors, []);
});

test("a small screen downloads half of the film", async (t) => {
  const { page, errors, frames, roll } = await home(t, { width: 390 });
  if (!(await page.locator(".how.rolling").count())) return t.skip("This computer draws no WebGL");
  await roll(0.5);
  await page.locator(".film-stage canvas.lit").waitFor();
  await page.waitForFunction(
    () => performance.getEntriesByType("resource").filter((r) => r.name.includes("/film/")).length >= 30,
  );
  assert.ok(frames.size <= 37, frames.size + " frames");
  assert.deepEqual(errors, []);
});

for (const [name, options] of [
  ["asks for less motion", { calm: true }],
  ["has no WebGL", { webgl: false }],
] as const)
  test("a visitor who " + name + " reads the same three steps as a list", async (t) => {
    const { page, errors, frames } = await home(t, options);
    assert.equal(await page.locator(".how.rolling").count(), 0);
    for (const step of ["Ask", "Hang up", "Pick up"])
      assert.ok(await page.locator(".how h3", { hasText: step }).isVisible(), step);
    assert.equal(frames.size, 0);
    assert.deepEqual(errors, []);
  });

test("each language key plays the two notes of its own telephone digit", async (t) => {
  const { page, errors } = await home(t, { calm: true });
  const heard = () => page.evaluate(() => (window as unknown as { notes: number[] }).notes.splice(0));
  await page.locator('#languages [aria-label="Hindi"]').click();
  assert.deepEqual(await heard(), [697, 1209]);
  await page.locator('#languages [aria-label="Malayalam"]').click();
  assert.deepEqual(await heard(), [770, 1336]);
  await page.locator('#languages [aria-label="English"]').click();
  assert.deepEqual(await heard(), [941, 1336]);
  assert.deepEqual(errors, []);
});

test("eleven languages flow from left to right, can be paused and stay readable for a screen reader", async (t) => {
  const { page, errors } = await home(t, {});
  const line = page.locator(".tongues-line");
  await line.scrollIntoViewIfNeeded();
  const places = () =>
    page.evaluate(() =>
      [".tongues-dim", ".tongues-lit .layer"].map(
        (s) => new DOMMatrix(getComputedStyle(document.querySelector(s)!).transform).m41,
      ),
    );
  // The page scrolls smoothly, and the line rests until it can be seen.
  await page.waitForFunction(() => document.querySelector<HTMLElement>(".tongues-dim")!.style.transform);
  const before = await places();
  await page.waitForTimeout(600);
  const after = await places();
  assert.ok(after[0]! > before[0]! + 5, "moved " + (after[0]! - before[0]!));
  assert.ok(Math.abs(after[0]! - after[1]!) < 1.5, "both layers show the same place");
  // It keeps moving, and faster, while the page itself is being scrolled.
  const steady = after[0]! - before[0]!;
  const start = (await places())[0]!;
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, i % 2 ? -60 : 60);
    await page.waitForTimeout(50);
  }
  assert.ok((await places())[0]! - start > steady, "scrolling pushes the line along");
  assert.equal(await page.locator(".tongues .sr li").count(), 11);
  assert.equal(await page.locator(".tongues-line > [aria-hidden=true]").count(), 2);
  await page.locator("#hold-line").focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#hold-line").innerText(), "Play");
  await page.waitForTimeout(150);
  const held = await places();
  await page.waitForTimeout(400);
  assert.deepEqual(await places(), held);
  assert.deepEqual(errors, []);
});

test("without motion the eleven languages stand still in full view", async (t) => {
  const { page } = await home(t, { calm: true, width: 320 });
  assert.equal(await page.locator(".tongues li:visible").count(), 11);
  assert.ok(await page.locator("#hold-line").isHidden());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
});
