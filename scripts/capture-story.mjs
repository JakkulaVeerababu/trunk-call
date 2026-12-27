/**
 * Capture a real local callback on a private scratch copy. No paid requests,
 * handset, API credentials or existing task history. About 70 seconds.
 * Run from the repo root with node scripts/capture-story.mjs.
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright";

const folder = resolve("data/story");
await mkdir(folder, { recursive: true });
const scratch = await mkdtemp(join(tmpdir(), "tc-film-"));
try {
  for (const name of [
    "src",
    "package.json",
    "public",
    "node_modules/ws",
    "node_modules/playwright",
    "node_modules/playwright-core",
  ]) {
    await cp(name, join(scratch, name), { recursive: true });
  }
  const server = spawn(process.execPath, ["src/server.ts"], {
    cwd: scratch,
    windowsHide: true,
    stdio: ["ignore", "pipe", "inherit"],
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TRUNK_BIND_HOST: "127.0.0.1", PORT: "0" },
  });
  const stopped = once(server, "exit");
  try {
    let logs = "";
    server.stdout.on("data", (b) => (logs += b));
    for (let k = 0; k < 180 && !logs.includes("localhost:") && server.exitCode === null; ++k) await wait(100);
    const port = /localhost:(\d+)/.exec(logs)?.[1];
    assert.ok(port && port !== "0");
    const url = "http://127.0.0.1:" + port;
    const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_PATH });
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 800 },
        deviceScaleFactor: 1.25,
        reducedMotion: "reduce",
      });
      await page.route("**/*", (r) =>
        r
          .request()
          .url()
          .startsWith(url + "/")
          ? r.continue()
          : r.abort(),
      );
      const shoot = async (name, element = page) => {
        await wait(300);
        await element.screenshot({ path: join(folder, name + ".png"), animations: "disabled" });
      };
      await page.goto(url + "/keypad.html");
      await page.locator("#test-ring:enabled").waitFor();
      await shoot("home");
      const start = Date.now();
      await page.locator("#test-ring").click();
      const status = page.locator("#watches .status");
      await status.filter({ hasText: "Scheduled" }).waitFor();
      await page.reload();
      await status.filter({ hasText: "Scheduled" }).waitFor();
      await shoot("scheduled");
      console.log("Reminder restored after reload.");
      await page.locator("#compare").click();
      const form = page.locator("#market-form");
      for (const [name, values] of Object.entries({
        crop: ["Tomato"],
        weight: ["500"],
        grade: ["Red"],
        place: ["Madanapalle, Annamayya, Andhra Pradesh", "Chittoor, Chittoor, Andhra Pradesh"],
        trip: ["600", "1400"],
        commission: ["0", "2"],
      }))
        for (const [i, v] of values.entries())
          await form
            .locator('[name="' + name + '"]')
            .nth(i)
            .fill(v);
      await shoot("mandi", page.locator("#market-box"));
      await page.keyboard.press("Escape");
      const answer = page.locator("#call").filter({ hasText: "Answer" });
      await answer.waitFor({ timeout: 80000 });
      const elapsed = Date.now() - start;
      assert.ok(elapsed >= 59000);
      await shoot("ringing");
      await answer.click();
      await status.filter({ hasText: "Delivered" }).waitFor();
      await shoot("answer");
      await page.getByRole("button", { name: /Mark done/ }).click();
      await page.locator("#history").click();
      await status.filter({ hasText: "Completed" }).waitFor();
      await shoot("completed");
      await page.goto(url + "/report.html");
      await page.locator("#report").waitFor();
      await shoot("report");
      console.log(
        "Actual browser reminder rang after " + (elapsed / 1000).toFixed(1) + "s. Confirmed delivered, completed.",
      );
    } finally {
      await browser.close();
    }
  } finally {
    if (server.exitCode === null) server.kill();
    await stopped;
  }
} finally {
  await rm(scratch, { recursive: true, force: true });
}
