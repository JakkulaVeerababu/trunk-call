import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const origin = "http://localhost:8868";

async function home(
  t: { after: (f: () => unknown) => void },
  options: { calm?: boolean; width?: number; webgl?: boolean; saveData?: boolean; light?: boolean },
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
  page.on("pageerror", (error) => errors.push(error.message));
  if (options.light) await page.addInitScript(() => localStorage.setItem("trunk-call-theme", "light"));
  if (options.saveData)
    await page.addInitScript(() => Object.defineProperty(navigator, "connection", { value: { saveData: true } }));
  if (options.webgl === false)
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || route.request().method() !== "GET") {
      errors.push("Unexpected request " + url.pathname);
      return route.abort();
    }
    if (url.pathname === "/api/info") return route.fulfill({ json: { ready: false } });
    if (url.pathname.startsWith("/handset/")) errors.push("Retired handset asset " + url.pathname);
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    return route.fulfill({ path: fileURLToPath(new URL("../public/" + file, import.meta.url)) });
  });
  await page.goto(origin);
  await page.waitForSelector("#hear:enabled");
  return { page, errors };
}

test("the voice arc moves left under a resting pointer and never changes the chosen language", async (t) => {
  const { page, errors } = await home(t, {});
  const card = page.locator('[data-language="te"]');
  const start = (await card.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.waitForFunction(
    (x) => document.querySelector('[data-language="te"]')!.getBoundingClientRect().x < x - 15,
    start.x,
  );
  assert.equal(await page.inputValue("#languages"), "te");
  assert.equal(await page.getAttribute("#audio", "src"), null);
  assert.equal(await page.locator("#phone, .film-track, .film-stage").count(), 0);
  assert.equal(await page.locator(".voice-card").count(), 11);
  await card.focus();
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.getAttribute(".voice-card:focus", "data-language"), "en");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.getAttribute(".voice-card:focus", "data-language"), "ta");
  await page.keyboard.press("Enter");
  assert.equal(await page.inputValue("#languages"), "ta");
  assert.equal(await page.getAttribute("#audio", "src"), "/samples/ta.mp3");
  await page.locator("#hear").click();
  const x = (await page.locator('[data-language="ta"]').boundingBox())!.x;
  await page.waitForFunction(
    (x) => document.querySelector('[data-language="ta"]')!.getBoundingClientRect().x < x - 12,
    x,
  );
  assert.deepEqual(errors, []);
});

test("swiping the voice cards does not start a call or play a recording", async (t) => {
  const { page, errors } = await home(t, { width: 390, calm: true });
  const rect = (await page.locator("#arc").boundingBox())!;
  await page.mouse.move(330, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(72, rect.y + rect.height / 2, { steps: 8 });
  await page.mouse.up();
  assert.equal(await page.getAttribute(".voice-card[tabindex='0']:visible", "data-language"), "ta");
  assert.equal(await page.locator(".voice-card[tabindex='0']").count(), 1);
  assert.equal(await page.getAttribute("#audio", "src"), null);
  assert.equal(await page.inputValue("#languages"), "te");
  assert.deepEqual(errors, []);
});

test("the full language picker works without canvas and on a data saving connection", async (t) => {
  const { page, errors } = await home(t, { width: 320, light: true, webgl: false, saveData: true });
  assert.equal(await page.innerText("#go-live"), "Try keypad");
  await page.selectOption("#languages", "ml");
  assert.equal(await page.getAttribute("#go-live", "href"), "/keypad.html?lang=ml");
  assert.equal(await page.locator("#languages option").count(), 11);
  assert.deepEqual(errors, []);
});

test("eleven languages flow from right to left without a break, also under the pointer", async (t) => {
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
  assert.ok(moved < -5, "moved " + moved);
  // Both copies are the same width and one of them fills the row, so the turn from the last to the first is not seen.
  const [first, second, shown] = await page.evaluate(() => [
    ...[...document.querySelectorAll(".strip ul")].map((list) => list.getBoundingClientRect().width),
    document.querySelector(".tongues-line")!.getBoundingClientRect().width,
  ]);
  assert.ok(Math.abs(first! - second!) < 0.1, first + " and " + second);
  assert.ok(first! >= shown!, first + " of " + shown);
  // A screen reader hears each language once.
  assert.equal(await page.locator(".strip ul:not([aria-hidden]) li").count(), 11);
  assert.equal(await page.locator(".strip ul[aria-hidden=true]").count(), 1);
  // Scrolling often leaves the pointer on the row. That must never look like a row that is stuck.
  await row.hover();
  await page.waitForTimeout(150);
  const under = await place();
  await page.waitForTimeout(400);
  assert.ok((await place()) - under < -5, "it stopped under the pointer");
  assert.deepEqual(errors, []);
});

test("without motion the eleven languages stand still in full view", async (t) => {
  const { page } = await home(t, { calm: true, width: 320 });
  assert.equal(await page.locator(".tongues li:visible").count(), 11);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".strip")!).transform), "none");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
});

test("the sentence lights up as it is read and goes dark on the way back", async (t) => {
  const { page, errors } = await home(t, {});
  const lit = () => page.locator("#say-title span.read").count();
  const all = await page.locator("#say-title span").count();
  assert.match((await page.textContent("#say-title"))!, /^A train time.*agree to a callback and hang up\.$/);
  assert.equal(await lit(), 0);
  const to = (top: number) =>
    page.evaluate((top) => {
      const box = document.querySelector("#say-title")!.getBoundingClientRect();
      scrollTo({ top: box.top + scrollY - innerHeight * top, behavior: "instant" });
    }, top);
  await to(0.5);
  await page.waitForFunction(() => document.querySelectorAll("#say-title span.read").length > 3);
  assert.ok((await lit()) < all);
  await to(-0.1);
  await page.waitForFunction((all) => document.querySelectorAll("#say-title span.read").length === all, all);
  await to(1.2);
  await page.waitForFunction(() => !document.querySelector("#say-title span.read"));
  assert.deepEqual(errors, []);
});

test("each topic pairs a question with its source names and domains", async (t) => {
  const { page, errors } = await home(t, { calm: true });
  for (const [topic, question, sites] of [
    ["Trains", /train/, ["etrain.info", "Indian Railways"]],
    ["Medicines", /medicine/, ["Jan Aushadhi"]],
    ["Crop prices", /onion/, ["Mandi Bhav India", "Kerala market prices", "Consumer Affairs"]],
    ["Hospitals", /hospital/, ["OpenStreetMap"]],
    ["Weather", /rain/, ["India Meteorological Department", "Yr weather"]],
    ["PIN codes", /PIN code/, ["Postal PIN Code"]],
  ] as const) {
    const button = page.getByRole("button", { name: topic, exact: true });
    await button.click();
    assert.match(await page.locator(".routes .now h3").innerText(), question);
    assert.equal(await button.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".routes .now").count(), 1);
    assert.deepEqual(await page.locator(".routes .now a").allInnerTexts(), sites);
  }
  assert.equal(await page.locator(".routes a").count(), 10);
  for (const link of await page.locator(".routes a").all()) {
    const href = new URL((await link.getAttribute("href"))!);
    assert.equal(href.protocol, "https:");
    assert.equal(await link.getAttribute("data-domain"), href.hostname.replace(/^www\./, ""));
  }
  assert.deepEqual(errors, []);
});

test("phone previews and source choices remain on the page until a visitor opens a tool or a link", async (t) => {
  const { page, errors } = await home(t, { width: 390, calm: true });
  const pane = page.locator("#show .on");
  await page.click("#preview-back");
  assert.equal(await page.innerText("#preview-name"), "Results preview");
  assert.equal(await pane.locator("strong").count(), 1);
  await page.click("#preview-next");
  await pane.locator(".voice-print").waitFor();
  assert.equal(await page.innerText("#preview-name"), "Call preview");
  const pathFits = await pane.locator(".voice-print").evaluate((svg: SVGSVGElement) => {
    const bounds = svg.getBBox(),
      frame = svg.viewBox.baseVal;
    return bounds.y >= frame.y && bounds.y + bounds.height <= frame.y + frame.height;
  });
  assert.ok(pathFits);
  const train = page.locator('[data-topic="train"] button');
  await train.click();
  assert.equal(await page.locator(".refs:visible").count(), 1);
  assert.equal(await page.locator("#refs-train a:visible").count(), 2);
  await train.press("ArrowDown");
  assert.equal(await page.locator("#refs-rain a:visible").count(), 2);
  await page.setViewportSize({ width: 1160, height: 780 });
  assert.ok(await page.locator(".preview-keys").isHidden());
  assert.ok(await page.locator(".beam").isVisible());
  assert.equal(await page.locator("#refs-rain a:visible").count(), 2);
  assert.equal(page.url(), origin + "/");
  assert.deepEqual(errors, []);
});

test("each tool brings its own panel, and every panel fits its frame", async (t) => {
  const { page, errors } = await home(t, { calm: true });
  for (const [width, height] of [
    [1280, 720],
    [1536, 730],
    [1920, 1080],
    [390, 844],
    [320, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    const rows = page.locator(".keys-grid li");
    for (let i = 0; i < 12; i++) {
      await rows.nth(i).locator("a").focus();
      await page.waitForFunction((i) => {
        const stage = document.querySelector("#show")!,
          pane = stage.children[i]!;
        return Math.abs(pane.getBoundingClientRect().top - stage.getBoundingClientRect().top) < 1;
      }, i);
      const look = (i: number) => {
        const stage = document.querySelector("#show")!,
          frame = stage.getBoundingClientRect(),
          panes = [...stage.children];
        const out = [...panes[i]!.querySelectorAll("*")].filter((element) => {
          const box = element.getBoundingClientRect();
          return (
            box.width > 0 &&
            (box.left < frame.left - 1 ||
              box.right > frame.right + 1 ||
              box.bottom > frame.bottom + 1 ||
              box.top < frame.top - 1)
          );
        });
        return {
          on: panes.findIndex((pane) => pane.classList.contains("on")),
          many: stage.querySelectorAll(".on").length,
          out: out.map((element) => element.tagName + " " + element.textContent!.trim().slice(0, 20)),
        };
      };
      // A busy computer needs a moment to lay out a new size. A panel that is really too full stays too full.
      let seen = await page.evaluate(look, i);
      for (let n = 0; n < 30 && seen.out.length; n++) {
        await page.waitForTimeout(100);
        seen = await page.evaluate(look, i);
      }
      assert.deepEqual(seen, { on: i, many: 1, out: [] }, width + "x" + height + " panel " + (i + 1));
    }
  }
  assert.deepEqual(errors, []);
});

test("the wheel turns by dragging and by keyboard, all the way round, and only the front card can be used", async (t) => {
  const { page, errors } = await home(t, {});
  const front = () => page.locator("#calls > .front").getAttribute("data-sample");
  const order = await page
    .locator("#calls > li")
    .evaluateAll((list) => list.map((li) => (li as HTMLElement).dataset.sample));
  assert.equal(new Set(order).size, 11);
  assert.equal(await front(), order[0]);
  await page.evaluate(() => {
    const box = document.querySelector("#wheel")!.getBoundingClientRect();
    scrollTo({ top: box.top + scrollY - 120, behavior: "instant" });
  });
  await page.waitForTimeout(150);
  const box = (await page.locator("#wheel").boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(760, y);
  await page.mouse.down();
  for (let x = 760; x >= 300; x -= 46) await page.mouse.move(x, y);
  await page.mouse.up();
  assert.equal(await front(), order[1]);
  await page.waitForTimeout(120);
  // A drag is not a press: nothing plays.
  assert.equal(await page.locator("#calls .playing").count(), 0);
  await page.locator("#calls > .front .ask").focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await front(), order[10]);
  assert.equal(await page.evaluate(() => document.activeElement?.closest("li")?.dataset.sample), order[10]);
  assert.equal(await page.locator("#calls > li:not([inert])").count(), 1);
  assert.deepEqual(errors, []);
});

test("automatic saved calls always travel left, including the wrap, with an accessible text control", async (t) => {
  const { page, errors } = await home(t, {});
  assert.equal(await page.locator("#wheel-toggle").count(), 0);
  const caption = page.locator("#wheel-now");
  const front = () => page.locator("#calls > .front").getAttribute("data-sample");
  const angle = () => page.locator("#calls").evaluate((list) => parseFloat(list.style.getPropertyValue("--angle")));
  await page.clock.install();
  const tick = () => page.clock.fastForward(8000);
  await tick();
  assert.equal(await front(), "te", "offscreen gallery waits");
  await page.evaluate(() => document.querySelector("#wheel")!.scrollIntoView({ behavior: "instant", block: "center" }));
  await caption.click();
  assert.equal(await caption.getAttribute("data-running"), "false");
  await tick();
  assert.equal(await front(), "te");
  await caption.click();
  const sample = page.locator('[data-sample="te"]');
  const rect = (await sample.boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  let x = rect.x;
  // A sliding transition once every few seconds isn't continuous motion.
  for (let i = 0; i < 8; i++) {
    await page.clock.fastForward(250);
    const left = (await sample.boundingBox())!.x;
    assert.ok(left < x, "the visible card must keep moving to the left under a resting pointer");
    x = left;
  }
  const seen = new Set();
  for (let i = 0; i < 11; i++) {
    seen.add(await front());
    const start = await angle();
    await tick();
    assert.ok((await angle()) < start, "rotation must always decrease");
  }
  assert.equal(seen.size, 11);
  assert.equal(await front(), "te");
  await tick();
  assert.equal(await front(), "ta");
  assert.match(await caption.innerText(), /Tamil/);
  assert.equal(await page.inputValue("#languages"), "te");
  assert.equal(await page.getAttribute("#go-live", "href"), "/keypad.html?lang=te");
  await page.locator("#calls .front .ask").focus();
  await tick();
  assert.equal(await front(), "ta", "keep a keyboard-focused card in place");
  await caption.focus();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator('#wheel-now[data-running="false"]').waitFor();
  await tick();
  assert.equal(await front(), "ta");
  assert.deepEqual(errors, []);
});

test("the gallery resumes after a mouse listener stops the sample and reads the transcript", async (t) => {
  const { page, errors } = await home(t, {});
  await page.clock.install();
  await page.evaluate(() => document.querySelector("#wheel")!.scrollIntoView({ behavior: "instant", block: "center" }));
  const sample = page.locator("#calls .front .ask");
  const box = (await sample.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.locator("#calls li.playing").waitFor();
  await page.clock.fastForward(600);
  await sample.click();
  await page.clock.fastForward(5000);
  assert.equal(await page.locator("#calls .front").getAttribute("data-sample"), "te");
  const left = (await sample.boundingBox())!.x;
  await page.clock.fastForward(400);
  assert.ok((await sample.boundingBox())!.x < left, "the transcript should glide with the wheel");
  await page.clock.fastForward(6600);
  assert.equal(await page.locator("#calls .front").getAttribute("data-sample"), "ta");
  assert.deepEqual(errors, []);
});

test("offscreen animations pause and restart as the page scrolls", async (t) => {
  const { page, errors } = await home(t, {});
  await page.waitForFunction(() => document.querySelector(".tools")!.classList.contains("asleep"));
  await page.evaluate(() =>
    scrollTo({ top: document.querySelector<HTMLElement>(".tools")!.offsetTop, behavior: "instant" }),
  );
  await page.waitForFunction(() => !document.querySelector(".tools")!.classList.contains("asleep"));
  await page.waitForFunction(() => document.querySelector(".hero")!.classList.contains("asleep"));
  assert.deepEqual(errors, []);
});

test("language cards clear the actions and the bridge in wide and short windows", async (t) => {
  const { page, errors } = await home(t, { calm: true });
  for (const [width, height] of [
    [320, 660],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1280, 720],
    [1536, 730],
    [1920, 1080],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const overlap = await page.evaluate(() => {
      const frame = document.querySelector(".voices")!.getBoundingClientRect();
      const actions = document.querySelector(".actions")!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>(".voice-card:not([hidden])")]
        .filter((card) => {
          const box = card.getBoundingClientRect();
          return (
            box.top < actions.bottom || box.bottom > frame.bottom + 18 || card.scrollHeight > card.clientHeight + 1
          );
        })
        .map((card) => card.dataset.language);
    });
    assert.deepEqual(overlap, [], width + "x" + height);
  }
  assert.deepEqual(errors, []);
});
