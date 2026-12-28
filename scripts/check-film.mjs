import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = new URL(process.argv[2] || "http://127.0.0.1:8787/");
assert.ok(["localhost", "127.0.0.1"].includes(url.hostname) && url.protocol === "http:");
const base = url.origin;
const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
page.setDefaultTimeout(11000);
const issues = [];
const res = [];
page.on("pageerror", (e) => issues.push(e.message));
page.on("response", (r) => {
  if (r.status() >= 400) issues.push([r.status(), r.url()]);
  if (r.url().includes("demo.mp4")) res.push(r.status());
});
await page.route("**/*", (r) =>
  r
    .request()
    .url()
    .startsWith(base + "/")
    ? r.continue()
    : r.abort(),
);
try {
  await page.goto(base);
  await page.waitForSelector("#hear:enabled");
  await page.click("#choose");
  await page.locator("#language-list button").nth(1).click();
  await page.waitForFunction(() => document.querySelector("#audio").currentTime > 0.22);
  await page.click("#listen-toggle");
  await page.waitForFunction(() => document.querySelector("#audio").paused);
  assert.ok((await page.locator("#graph .heard").count()) > 0);
  await page.locator("#scrub").focus();
  await page.keyboard.press("End");
  await page.waitForFunction(() => document.querySelector("#audio").currentTime > 3.5);
  await page.click("#listen-toggle");
  await page.waitForFunction(
    () => !document.querySelector("#audio").paused && document.querySelector("#audio").currentTime < 2,
  );
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelector("#audio").paused);
  console.log("Audio pause, seek, replay and dismiss passed.");
  await page.click(".film");
  // Home keeps navigation and incoming calls alive while the film runs in a frame.
  async function storyFrame() {
    await page.waitForURL(base + "/#story");
    const view = page.frameLocator("#workspace-frame");
    await view.locator("#film").waitFor();
    return (await page.locator("#workspace-frame").elementHandle()).contentFrame();
  }
  let story = await storyFrame();
  await story.waitForSelector("#film");
  await story.waitForSelector(".chapter");
  await story.evaluate(() => document.fonts.ready);
  console.log(
    await story.evaluate(() => {
      const v = document.querySelector("#film");
      return [v.duration, v.error?.message, v.canPlayType('video/mp4; codecs="avc1.42E01E"'), v.currentSrc];
    }),
  );
  await story.waitForFunction(() => document.querySelector("#film").duration === 60);
  assert.equal(await story.innerText("#runtime"), "01:00");
  assert.equal(await story.locator(".chapter").count(), 7);
  await story.waitForFunction(() => document.querySelector("#film").readyState >= 1);
  await page.waitForTimeout(320);

  await story.locator(".chapter").nth(2).click();
  await story.waitForFunction(
    () =>
      document.querySelector("#film").currentTime > 10.6 &&
      document.querySelector("#film").textTracks[0].activeCues?.length === 1,
  );
  await story.evaluate(() => document.querySelector("#film").pause());
  console.log("English", await story.evaluate(() => document.querySelector("#film").textTracks[0].activeCues[0].text));
  await story.selectOption("#language", "te");
  await story.waitForFunction(() => document.querySelector("#film").textTracks[1].activeCues?.length === 1);
  console.log("Telugu", await story.evaluate(() => document.querySelector("#film").textTracks[1].activeCues[0].text));
  await story.selectOption("#language", "");
  assert.ok(
    await story.evaluate(() => [...document.querySelector("#film").textTracks].every((t) => t.mode === "disabled")),
  );
  for (let i = 0; i < 7; i++) {
    await story.locator(".chapter").nth(i).click();
    await story.waitForFunction(
      (i) =>
        document.querySelectorAll(".chapter")[i].getAttribute("aria-current") === "true" &&
        !document.getElementById("film").seeking,
      i,
    );
    await story.evaluate(() => document.getElementById("film").pause());
  }
  await story.click("summary");
  await story.selectOption("#trans-lang", "te");
  await story.waitForFunction(() => document.querySelector("#text p span")?.lang === "te");
  assert.equal(await story.locator("#text button").count(), 18);
  await story.locator("#text button").nth(9).click();
  await story.waitForFunction(
    () => document.querySelector("#film").currentTime >= 29.88 && document.querySelector("#film").currentTime <= 32.5,
  );
  await story.evaluate(() => document.querySelector("#film").pause());
  await story.click("summary");
  await story.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  for (const width of [320, 360, 390, 430, 750, 821, 980, 1034, 1240, 1440, 1920]) {
    await page.setViewportSize({ width, height: 860 });
    assert.equal(
      await story.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      "overflow at " + width,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  story = await storyFrame();
  await story.waitForSelector("#runtime:visible");
  await story.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);

  assert.ok(
    await story.locator("#film").evaluate((v) => v.currentSrc.includes("film-720.mp4") && v.videoHeight === 720),
  );
  assert.match(await story.locator("#save-film").getAttribute("href"), /film-720\.mp4/);
  await story.locator(".chapter").last().click();
  await story.evaluate(() => {
    document.querySelector("#film").currentTime = 59.5;
  });
  await story.waitForSelector("#next-step:visible");
  await story.click("#next-step a");

  await page.waitForURL(base + "/#keypad/te/train");
  const keypad = page.frameLocator("#workspace-frame");
  await keypad.locator("#test-ring").waitFor();
  assert.match(await keypad.locator("#demo-detail").innerText(), /Godavari Express/);
  assert.match(await page.locator("#workspace-frame").getAttribute("src"), /sample=train/);
  console.log("All chapters, 18 entries, 11 widths and play controls passed.", res);
  assert.deepEqual(issues, []);
} finally {
  await browser.close();
}
