import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const origin = "http://localhost:8868";

async function home(
  t: { after: (f: () => unknown) => void },
  options: { calm?: boolean; width?: number; webgl?: boolean; saveData?: boolean },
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
  const photographs = new Set<number>();
  page.on("pageerror", (error) => errors.push(error.message));
  if (options.saveData)
    await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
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
    const frame = /^\/handset\/film\/(m\/)?(\d+)\.webp$/.exec(url.pathname);
    if (frame) (frame[1] ? frames : photographs).add(Number(frame[2]));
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
  return { page, errors, frames, photographs, roll };
}

test("scrolling turns the three steps into a film, forwards and backwards", async (t) => {
  const { page, errors, roll } = await home(t, {});
  if (!(await page.locator(".how.rolling").count())) return t.skip("This computer draws no WebGL");
  const act = (n: number) => page.locator('.how[data-act="' + n + '"]').waitFor();
  const words = page.locator(".film-lcd strong");
  // The old words leave before the new ones arrive, so wait until the new ones can be seen.
  const reads = (text: RegExp) => page.locator(".how li.on").filter({ hasText: text, visible: true }).waitFor();
  await page.evaluate(() => {
    const watch = () => {
      const seen = [...document.querySelectorAll(".how li")].filter((step) => {
        const style = getComputedStyle(step);
        return style.visibility === "visible" && Number(style.opacity) > 0.05;
      });
      if (seen.length > 1) document.body.dataset.twoHeadlines = "yes";
      requestAnimationFrame(watch);
    };
    watch();
  });
  await roll(0.3);
  await page.locator(".film-stage canvas.lit").waitFor();
  await act(0);
  assert.equal(await words.innerText(), "Listening");
  await reads(/^Ask/);
  await roll(0.65);
  await act(1);
  await page.waitForFunction(() => Number(document.querySelector<HTMLElement>(".film-lcd")!.style.opacity) < 0.05);
  await reads(/^Hang up/);
  await roll(1);
  await act(2);
  await page.waitForFunction(() => document.querySelector(".film-lcd strong")!.textContent === "5:20 PM");
  await reads(/may not come/);
  assert.equal(await page.locator(".how li.on").count(), 1);
  await roll(0.1);
  await act(0);
  assert.equal(await words.innerText(), "Listening");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  assert.equal(await page.evaluate(() => document.body.dataset.twoHeadlines), undefined, "two headlines at once");
  assert.deepEqual(errors, []);
});

test("the film moves on light frames and takes one large photograph only when it rests", async (t) => {
  const { page, errors, frames, photographs, roll } = await home(t, { width: 390 });
  if (!(await page.locator(".how.rolling").count())) return t.skip("This computer draws no WebGL");
  await page.evaluate(() => {
    const box = document.querySelector(".film-track")!.getBoundingClientRect();
    scrollTo({ top: box.top + scrollY, behavior: "instant" });
  });
  await page.locator(".film-stage canvas.lit").waitFor();
  photographs.clear();
  // The page never rests for as long as this lasts, so no large picture may be asked for.
  await page.evaluate(async () => {
    const box = document.querySelector(".film-track")!.getBoundingClientRect(),
      top = box.top + scrollY,
      long = box.height - innerHeight;
    for (let i = 1; i <= 60; i++) {
      scrollTo({ top: top + (long * 0.5 * i) / 60, behavior: "instant" });
      await new Promise((next) => setTimeout(next, 25));
    }
  });
  assert.equal(photographs.size, 0, "large photographs while it moves");
  const rested = page.waitForResponse((response) => /\/film\/\d+\.webp$/.test(response.url()));
  await roll(0.5);
  await rested;
  assert.ok(photographs.size <= 2, photographs.size + " large photographs");
  assert.ok(frames.size > 30, frames.size + " light frames");
  assert.deepEqual(errors, []);
});

test("a visitor who saves data gets half of the light frames and no large photograph", async (t) => {
  const { page, errors, frames, photographs, roll } = await home(t, { width: 390, saveData: true });
  if (!(await page.locator(".how.rolling").count())) return t.skip("This computer draws no WebGL");
  await roll(0.5);
  await page.locator(".film-stage canvas.lit").waitFor();
  await page.waitForFunction(
    () => performance.getEntriesByType("resource").filter((r) => r.name.includes("/film/m/")).length >= 30,
  );
  await page.waitForTimeout(700);
  assert.ok(frames.size <= 37, frames.size + " frames");
  assert.equal(photographs.size, 0);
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

test("eleven languages flow from left to right without a break and rest under the pointer", async (t) => {
  const { page, errors } = await home(t, {});
  const row = page.locator(".tongues-line");
  await page.evaluate(() => {
    const box = document.querySelector(".tongues")!.getBoundingClientRect();
    scrollTo({ top: box.top + scrollY - 200, behavior: "instant" });
  });
  await page.mouse.move(5, 5);
  const place = () =>
    page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector(".strip")!).transform).m41);
  const before = await place();
  await page.waitForTimeout(600);
  const moved = (await place()) - before;
  assert.ok(moved > 5, "moved " + moved);
  // Both copies are the same width and one of them fills the row, so the turn from the last to the first is not seen.
  const [first, second, shown] = await page.evaluate(() => [
    ...[...document.querySelectorAll(".strip ul")].map((list) => list.getBoundingClientRect().width),
    document.querySelector(".tongues-line")!.getBoundingClientRect().width,
  ]);
  assert.equal(first, second);
  assert.ok(first! >= shown!, first + " of " + shown);
  // A screen reader hears each language once.
  assert.equal(await page.locator(".strip ul:not([aria-hidden]) li").count(), 11);
  assert.equal(await page.locator(".strip ul[aria-hidden=true]").count(), 1);
  await row.hover();
  await page.waitForTimeout(150);
  const held = await place();
  await page.waitForTimeout(400);
  assert.equal(await place(), held);
  assert.deepEqual(errors, []);
});

test("without motion the eleven languages stand still in full view", async (t) => {
  const { page } = await home(t, { calm: true, width: 320 });
  assert.equal(await page.locator(".tongues li:visible").count(), 11);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".strip")!).transform), "none");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
});
