import assert from "node:assert/strict";
import { chromium } from "playwright";

const url = new URL(process.argv[2] || "http://127.0.0.1:48763/");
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
  await page.waitForSelector("#film");
  await page.waitForSelector(".chapter");
  await page.evaluate(() => document.fonts.ready);
  console.log(
    await page.evaluate(() => {
      const v = document.querySelector("#film");
      return [v.duration, v.error?.message, v.canPlayType('video/mp4; codecs="avc1.42E01E"'), v.currentSrc];
    }),
  );
  await page.waitForFunction(() => document.querySelector("#film").duration === 60);
  assert.equal(await page.innerText("#runtime"), "01:00");
  assert.equal(await page.locator(".chapter").count(), 7);
  await page.waitForFunction(() => document.querySelector("#film").readyState >= 1);
  await page.waitForTimeout(320);

  await page.locator(".chapter").nth(2).click();
  await page.waitForFunction(
    () =>
      document.querySelector("#film").currentTime > 10.6 &&
      document.querySelector("#film").textTracks[0].activeCues?.length === 1,
  );
  await page.evaluate(() => document.querySelector("#film").pause());
  console.log("English", await page.evaluate(() => document.querySelector("#film").textTracks[0].activeCues[0].text));
  await page.selectOption("#language", "te");
  await page.waitForFunction(() => document.querySelector("#film").textTracks[1].activeCues?.length === 1);
  console.log("Telugu", await page.evaluate(() => document.querySelector("#film").textTracks[1].activeCues[0].text));
  await page.selectOption("#language", "");
  assert.ok(
    await page.evaluate(() => [...document.querySelector("#film").textTracks].every((t) => t.mode === "disabled")),
  );
  for (let i = 0; i < 7; i++) {
    await page.locator(".chapter").nth(i).click();
    await page.waitForFunction(
      (i) =>
        document.querySelectorAll(".chapter")[i].getAttribute("aria-current") === "true" &&
        !document.getElementById("film").seeking,
      i,
    );
    await page.evaluate(() => document.getElementById("film").pause());
  }
  await page.click("summary");
  await page.selectOption("#trans-lang", "te");
  await page.waitForFunction(() => document.querySelector("#text p span")?.lang === "te");
  assert.equal(await page.locator("#text button").count(), 18);
  await page.locator("#text button").nth(9).click();
  await page.waitForFunction(
    () => document.querySelector("#film").currentTime >= 29.88 && document.querySelector("#film").currentTime <= 32.5,
  );
  await page.evaluate(() => document.querySelector("#film").pause());
  await page.click("summary");
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  for (const width of [320, 360, 390, 430, 750, 821, 980, 1034, 1240, 1440, 1920]) {
    await page.setViewportSize({ width, height: 860 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
      "overflow at " + width,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.waitForSelector("#runtime:visible");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);

  assert.ok(
    await page.locator("#film").evaluate((v) => v.currentSrc.includes("film-720.mp4") && v.videoHeight === 720),
  );
  assert.match(await page.locator("#save-film").getAttribute("href"), /film-720\.mp4/);
  await page.locator(".chapter").last().click();
  await page.evaluate(() => {
    document.querySelector("#film").currentTime = 59.5;
  });
  await page.waitForSelector("#next-step:visible");
  await page.click("#next-step a");
  await page.waitForSelector("#test-ring");
  assert.match(await page.innerText("#demo-detail"), /Godavari Express/);
  assert.equal(new URL(page.url()).searchParams.get("sample"), "train");
  console.log("All chapters, 18 entries, 11 widths and play controls passed.", res);
  assert.deepEqual(issues, []);
} finally {
  await browser.close();
}
