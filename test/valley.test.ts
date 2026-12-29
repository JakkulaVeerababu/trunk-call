import assert from "node:assert/strict";
import { after, before, type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright";
import { LANGUAGES } from "../src/config.ts";

const origin = "http://localhost:8883";
let browser: Browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
});
after(async () => {
  await browser?.close();
});

async function home(options: { calm?: boolean; light?: boolean; width?: number; alone?: boolean } = {}) {
  const page = await browser.newPage({
    viewport: { width: options.width ?? 1280, height: 800 },
    reducedMotion: options.calm ? "reduce" : "no-preference",
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(25_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(
    (light) => localStorage.setItem("trunk-call-theme", light ? "light" : "dark"),
    options.light,
  );
  if (options.alone) await page.addInitScript(() => Reflect.deleteProperty(window, "Worker"));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== "GET") {
      errors.push("Unexpected request " + url.pathname);
      return route.abort();
    }
    if (url.pathname === "/api/info")
      return route.fulfill({
        json: {
          inviteRequired: false,
          invited: true,
          ready: true,
          webCallRupees: 1.5,
          languages: LANGUAGES,
          sites: [],
        },
      });
    if (url.pathname.startsWith("/api/")) return route.fulfill({ status: 404, json: {} });
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    return route.fulfill({ path: fileURLToPath(new URL("../public/" + file, import.meta.url)) });
  });
  await page.goto(origin);
  await page.locator("#scene.lit").waitFor();
  return { page, errors };
}

test("the train and its reflection cross from left to right below the language cards", async () => {
  const { page, errors } = await home();
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [1440, 900],
  ] as const) {
    const previous = await page.locator(".run").elementHandle();
    await page.setViewportSize({ width, height });
    if (width !== 1280) await previous.waitForElementState("hidden");
    const start = await page.locator(".run").evaluate((run) => run.getBoundingClientRect().left);
    await page.waitForFunction(
      (from) => document.querySelector(".run")!.getBoundingClientRect().left > from + 15,
      start,
    );
    const layout = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      return {
        gap: box(".train").top - box(".voices").bottom,
        aligned: box(".train").left === box(".mirror").left,
        facingRight: [...document.querySelectorAll(".run canvas")].every(
          (layer) => new DOMMatrix(getComputedStyle(layer).transform).a < 0,
        ),
      };
    });
    assert.ok(layout.gap > 0, "train must clear the cards at " + width);
    assert.ok(layout.aligned && layout.facingRight);
  }
  assert.deepEqual(
    await page.evaluate(() => [...document.querySelector("#scene .view")!.children].map((layer) => layer.className)),
    ["sky", "land", "run", "bridge"],
  );
  // A picture nobody can see does not move, and nothing here can be pressed by mistake.
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".run")!).animationPlayState === "paused");
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#scene")!).pointerEvents), "none");
  assert.deepEqual(errors, []);
  await page.close();
});

test("morning and night each have their own valley", async () => {
  const { page, errors } = await home();
  const middle = () =>
    page.evaluate(() => {
      const view = [...document.querySelectorAll<HTMLElement>("#scene .view")].find((item) => item.offsetParent)!;
      // The hills just above the bridge, beside the light
      const sky = view.querySelector<HTMLCanvasElement>(".sky")!;
      const [r, g, b] = sky.getContext("2d")!.getImageData(sky.width * 0.8, sky.height * 0.62, 1, 1).data;
      return (r! + g! + b!) / 3;
    });
  assert.ok((await middle()) < 130);
  await page.click(".theme-switch");
  await page.waitForFunction(() => document.querySelector<HTMLElement>("#scene .view.light")?.offsetParent);
  assert.ok((await middle()) > 200);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the valley also appears without a painter thread, without motion and on the narrowest phone", async () => {
  const { page, errors } = await home({ alone: true, calm: true, light: true, width: 320 });
  assert.equal(await page.locator("#scene .view.light canvas").count(), 5);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".run")!).animationName), "none");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  await page.close();
});

test("a question typed on the home page waits on the keypad in its own language and is not sent", async () => {
  const { page, errors } = await home();
  const sockets: string[] = [];
  page.on("websocket", (socket) => sockets.push(new URL(socket.url()).pathname));
  await page.locator("#try-asks button").nth(2).click();
  const tamil = await page.inputValue("#try-say");
  assert.match(tamil, /[\u0b80-\u0bff]/);
  assert.equal(await page.getAttribute("#try-say", "lang"), "ta");
  await page.press("#try-say", "Enter");
  await page.waitForURL(/keypad\.html\?lang=ta/);
  await page.waitForSelector("#say:visible");
  assert.equal(await page.inputValue("#say"), tamil);
  // The keypad may listen for a callback, but no call has started.
  assert.ok(!sockets.includes("/call"));
  assert.deepEqual(errors, []);
  await page.close();
});

test("the letters are drawn at the size they are shown, also when a section is small for a moment", async () => {
  for (const light of [false, true]) {
    const { page, errors } = await home({ light });
    await page.waitForFunction(() => !document.body.classList.contains("warming") && !document.querySelector(".warm"));
    const sizes = await page.evaluate(() =>
      ["letters", "try-letters"].map((id) => {
        const canvas = document.getElementById(id) as HTMLCanvasElement;
        return [canvas.width, canvas.clientWidth];
      }),
    );
    for (const [drawn, shown] of sizes) assert.equal(drawn, shown);
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test("the name, the last banner and the departure board look out on the same valley", async () => {
  const { page, errors } = await home();
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  await page.locator("#wordmark.lit").waitFor();
  const filled = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>("#wordmark")!;
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    let ink = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]! > 128) ink++;
    return ink / (data.length / 4);
  });
  await page.locator("#glyphs.lit").waitFor();
  // Letters, not a solid picture and not an empty one
  assert.ok(filled > 0.25 && filled < 0.75, "filled " + filled);
  await page.evaluate(() => document.querySelector("#show")!.scrollIntoView({ behavior: "instant" }));
  await page.locator("#night.lit").waitFor({ state: "attached" });
  assert.deepEqual(errors, []);
  await page.close();
});

test("the opening waves light up while the headline stays clear and the bridge keeps its own colours", async (t) => {
  const { page, errors } = await home();
  // The bridge has no light of its own. Only the train moves there.
  const bridge = () =>
    page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>("#scene .view.dark .bridge")!;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += data[i + 1]! * data[i + 3]! * ((i % 9973) + 1);
      return sum;
    });
  const calm = await bridge();
  const sample = () =>
    page.evaluate(() => {
      const sky = document.querySelector<HTMLCanvasElement>("#signal-sky")!;
      const middle = sky.getContext("2d")!.getImageData(sky.width * 0.45, 0, sky.width * 0.1, sky.height).data;
      for (let i = 3; i < middle.length; i += 4) if (middle[i]) throw Error("Light behind the headline");
      return [sky].map((canvas) => {
        const { width, height } = canvas;
        const pixels = canvas.getContext("2d")!.getImageData(0, height * 0.55, width, height * 0.17).data;
        let sum = 0;
        for (let i = 0; i < pixels.length; i += 4) sum += pixels[i + 1]! * pixels[i + 3]! * (i + 1);
        return sum;
      });
    });
  await page.waitForTimeout(700);
  assert.equal(await bridge(), calm);
  await checkLightMotion(t, page, sample);
  assert.deepEqual(errors, []);
  await page.close();
});

test("the light travels through both letter fields and their reflections, and respects reduced motion", async (t) => {
  const { page, errors } = await home({ width: 1440 });
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
  for (const id of ["glyphs", "wordmark"]) await page.locator("#" + id + ".lit").waitFor();
  // Read thin slices well above and below the moving train. A train alone
  // must not pass the check for light in the sky or the water.
  const sample = () =>
    page.evaluate(() =>
      ["glyphs", "wordmark"].flatMap((id) => {
        const c = document.getElementById(id) as HTMLCanvasElement;
        return [0.27, 0.86].map((part) => {
          const pixels = c.getContext("2d")!.getImageData(0, c.height * part, c.width, 8).data;
          let sum = 0;
          for (let i = 0; i < pixels.length; i += 4) sum += pixels[i + 1]! * (i + 1);
          return sum;
        });
      }),
    );
  await checkLightMotion(t, page, sample);
  assert.deepEqual(errors, []);
  await page.close();
});

async function checkLightMotion(t: TestContext, page: Page, sample: () => Promise<number[]>) {
  const before = await t.waitFor(async () => {
    const values = await sample();
    assert.ok(values.every((light) => light > 0));
    return values;
  });
  await t.waitFor(
    async () => {
      const after = await sample();
      assert.ok(
        before.every((light, i) => after[i] !== light),
        JSON.stringify({ before, after }),
      );
    },
    { timeout: 5000 },
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const still = await sample();
  assert.ok(still.every((light) => light > 0));
  await page.waitForTimeout(220);
  assert.deepEqual(await sample(), still);
}

test("nothing is cut off between a very small window and a wide screen", async () => {
  const { page, errors } = await home({ calm: true });
  for (const width of [280, 303, 360, 430, 760, 900, 1160, 1440, 2200]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const cut = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          "h1, h2:not(.sr), .topbar :is(a, button), .actions .btn, .keys-grid h3, .routes button, .end a, #try-asks button",
        ),
      ]
        .filter((item) => item.offsetParent && !item.closest(".cards, #calls, dialog, .film-view"))
        .filter((item) => {
          const words = document.createRange();
          words.selectNodeContents(item);
          return Math.max(words.getBoundingClientRect().right, item.getBoundingClientRect().right) > innerWidth + 1;
        })
        .map((item) => item.textContent),
    );
    assert.deepEqual(cut, [], "at " + width);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "at " + width);
  }
  assert.deepEqual(errors, []);
  await page.close();
});
