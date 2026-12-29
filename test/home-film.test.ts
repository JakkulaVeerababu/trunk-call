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
  const frames = new Set<number>();
  const photographs = new Set<number>();
  const white = new Set<string>();
  page.on("pageerror", (error) => errors.push(error.message));
  if (options.light) await page.addInitScript(() => localStorage.setItem("trunk-call-theme", "light"));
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
    const frame = /^\/handset\/film\/(?:day\/)?(m\/)?(\d+)\.webp$/.exec(url.pathname);
    if (/\/day/.test(url.pathname)) white.add(url.pathname);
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
  return { page, errors, frames, photographs, white, roll };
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

test("eleven languages flow from left to right without a break, also under the pointer", async (t) => {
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
  assert.ok((await place()) - under > 5, "it stopped under the pointer");
  assert.deepEqual(errors, []);
});

test("without motion the eleven languages stand still in full view", async (t) => {
  const { page } = await home(t, { calm: true, width: 320 });
  assert.equal(await page.locator(".tongues li:visible").count(), 11);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector(".strip")!).transform), "none");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
});

test("the white room is downloaded only by visitors who use light mode", async (t) => {
  const { page, errors, white, roll } = await home(t, {});
  if (!(await page.locator("#phone.lit").count())) await page.waitForTimeout(1500);
  if (!(await page.locator(".how.rolling").count())) return t.skip("This computer draws no WebGL");
  await roll(0.3);
  await page.locator(".film-stage canvas.lit").waitFor();
  assert.equal(white.size, 0);
  await page.locator(".topbar .theme-switch").click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
  await page.waitForFunction(
    () => performance.getEntriesByType("resource").filter((r) => r.name.includes("/film/day/m/")).length > 20,
  );
  assert.ok(white.has("/handset/day.webp"));
  assert.deepEqual(errors, []);
});

test("the sentence lights up as it is read and goes dark on the way back", async (t) => {
  const { page, errors } = await home(t, {});
  const lit = () => page.locator("#say-title span.read").count();
  const all = await page.locator("#say-title span").count();
  assert.match((await page.textContent("#say-title"))!, /^The internet asks .* the answer rings you back\.$/);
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

test("a question lights its own line and names exactly the pages that can answer it", async (t) => {
  const { page, errors } = await home(t, { calm: true });
  for (const [question, sites] of [
    [/train/, ["etrain.info", "Indian Railways"]],
    [/medicine/, ["Jan Aushadhi"]],
    [/onion/, ["Mandi Bhav India", "Kerala market prices", "Consumer Affairs"]],
  ] as const) {
    const button = page.locator(".routes button", { hasText: question });
    await button.click();
    assert.equal(await button.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".routes .now").count(), 1);
    assert.deepEqual(await page.locator(".routes .now a").allInnerTexts(), sites);
  }
  assert.equal(await page.locator(".routes a").count(), 10);
  for (const link of await page.locator(".routes a").all()) assert.match((await link.getAttribute("href"))!, /^https:/);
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
      const seen = await page.evaluate((i) => {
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
      }, i);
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

test("saved calls rotate to the right without changing the caller's language or interrupting reading", async (t) => {
  const { page, errors } = await home(t, {});
  const toggle = page.locator("#wheel-toggle");
  const front = () => page.locator("#calls > .front").getAttribute("data-sample");
  const angle = () => page.locator("#calls").evaluate((list) => parseFloat(list.style.getPropertyValue("--angle")));
  await page.clock.install();
  const tick = () => page.clock.fastForward(5600);
  await tick();
  assert.equal(await front(), "te", "the wheel starts offscreen");
  await page.locator("#wheel").scrollIntoViewIfNeeded();
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-label"), "Start rotation");
  await tick();
  assert.equal(await front(), "te");
  await toggle.click();
  assert.equal(await page.getAttribute("#wheel-now", "aria-live"), "off");
  const start = await angle();
  await tick();
  assert.ok((await angle()) > start, "rotate right even when wrapping from the first card to the last");
  assert.equal(await front(), "en");
  assert.match(await page.innerText("#wheel-now"), /English/);
  assert.equal(await page.innerText("#chosen"), "Telugu");
  assert.equal(await page.getAttribute("#go-live", "href"), "/keypad.html?lang=te");
  const play = page.locator("#calls .front .ask");
  await play.focus();
  await tick();
  assert.equal(await front(), "en", "keep the focused card in place");
  await play.press("Enter");
  assert.equal(await page.innerText("#chosen"), "English");
  await play.press("Enter");
  await toggle.focus();
  await tick();
  assert.equal(await front(), "en", "leave the transcript open after playback");
  assert.equal(await toggle.getAttribute("data-running"), "false");
  await toggle.click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator('#wheel-toggle[data-running="false"]').waitFor();
  await tick();
  assert.equal(await front(), "en");
  assert.deepEqual(errors, []);
});

test("nothing stays half prepared, and what cannot be seen does not move", async (t) => {
  const { page, errors } = await home(t, {});
  // The light behind the phone goes on last. From there every section passes through once and then rests.
  await page.locator("#field.lit").waitFor();
  await page.waitForTimeout(300);
  await page.waitForFunction(() => !document.querySelector(".warm") && !document.body.classList.contains("warming"));
  await page.waitForTimeout(500);
  assert.equal(await page.locator(".warm").count(), 0);
  await page.waitForFunction(() => document.querySelector(".tools")!.classList.contains("asleep"));
  await page.evaluate(() =>
    scrollTo({ top: document.querySelector<HTMLElement>(".tools")!.offsetTop, behavior: "instant" }),
  );
  await page.waitForFunction(() => !document.querySelector(".tools")!.classList.contains("asleep"));
  await page.waitForFunction(() => document.querySelector(".hero")!.classList.contains("asleep"));
  assert.deepEqual(errors, []);
});

test("the cards around the phone never cover its keys or the words beside it", async (t) => {
  const { page, errors } = await home(t, { calm: true });
  for (const [width, height] of [
    [1024, 768],
    [1280, 720],
    [1536, 730],
    [1920, 1080],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    // A busy computer needs a moment to lay out a new size. A card that really covers a key stays there.
    const look = () => {
      const keys = [...document.querySelectorAll(".phone-keys button, .intro > p:first-of-type, .actions .btn")].map(
        (key) => key.getBoundingClientRect(),
      );
      return [...document.querySelectorAll(".card")].flatMap((card) => {
        const box = card.getBoundingClientRect();
        return keys
          .filter(
            (key) =>
              key.left + Math.min(20, key.width / 4) < box.right &&
              key.right - Math.min(20, key.width / 4) > box.left &&
              key.top < box.bottom &&
              key.bottom > box.top,
          )
          .map(() => card.className);
      });
    };
    let covered = await page.evaluate(look);
    for (let i = 0; i < 30 && covered.length; i++) {
      await page.waitForTimeout(100);
      covered = await page.evaluate(look);
    }
    assert.deepEqual(covered, [], width + "x" + height);
  }
  assert.deepEqual(errors, []);
});
