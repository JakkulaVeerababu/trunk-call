/** End-to-end browser callback with a real clock, isolated from caller data and Sarvam. */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../", import.meta.url));
const tmp = await mkdtemp(join(tmpdir(), "trunk-bell-"));
try {
  for (const name of [
    "src",
    "public",
    "package.json",
    "node_modules/ws",
    "node_modules/playwright",
    "node_modules/playwright-core",
  ]) {
    await cp(join(root, name), join(tmp, name), { recursive: true });
  }
  const app = spawn(process.execPath, ["src/server.ts"], {
    cwd: tmp,
    windowsHide: true,
    env: { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, PORT: "0", TRUNK_BIND_HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const exited = once(app, "exit");
  let output = "";
  app.stdout.on("data", (chunk) => {
    output += String(chunk);
  });
  try {
    for (let i = 0; i < 150 && !output.includes("localhost:") && app.exitCode === null; i++) await wait(100);
    const port = /localhost:(\d+)/.exec(output)?.[1];
    assert.ok(port && port !== "0", "Test server did not bind a local port");
    const url = "http://127.0.0.1:" + port;
    const browser = await chromium.launch({ headless: true, executablePath: process.env.BROWSER_PATH });
    try {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await page.route("**/*", (route) =>
        route
          .request()
          .url()
          .startsWith(url + "/")
          ? route.continue()
          : route.abort(),
      );
      await page.goto(url + "/keypad.html?lang=te&sample=train#tasks");
      await page.locator('[data-id="te"][aria-checked="true"]').waitFor();
      const began = Date.now();
      await page.locator("#test-ring").click();
      const status = page.locator("#watches .status");
      await status.filter({ hasText: "Scheduled" }).waitFor();
      await page.reload();
      await status.filter({ hasText: "Scheduled" }).waitFor();
      console.log("Scheduled and restored on reload. Waiting for the actual bell.");
      const answer = page.locator("#call").filter({ hasText: "Answer" });
      await answer.waitFor({ timeout: 80_000 });
      const elapsed = Date.now() - began;
      assert.ok(elapsed >= 59000, "Unexpected early callback");
      await answer.click();
      await status.filter({ hasText: "Delivered" }).waitFor();
      await page.locator("#lcd-text").filter({ hasText: "5:20 PM" }).waitFor();
      const delivered = page.locator('#watches > li:has(.status[data-state="delivered"])');
      assert.match(await delivered.innerText(), /Godavari Express.*5:20 PM/);
      await delivered.getByRole("button", { name: /^Not yet · 15 min/ }).waitFor();
      const audio = delivered.locator('audio[aria-label="Replay the Telugu answer"]');
      await audio.waitFor();
      assert.equal(await audio.getAttribute("src"), "/samples/train-reply.mp3");
      // No extra click. The Answer gesture must actually start decoding and
      // playing the saved reply, even after the original page was reloaded.
      await page.waitForFunction(
        (expected) => {
          const player = document.querySelector<HTMLAudioElement>(
            '#watches > li:has(.status[data-state="delivered"]) audio',
          );
          return (
            player &&
            player.currentSrc === expected &&
            !player.error &&
            player.duration > 1 &&
            player.played.length > 0 &&
            player.currentTime > 0.25
          );
        },
        url + "/samples/train-reply.mp3",
        { timeout: 10_000 },
      );
      console.log("Verified 5:20 PM, playback of the saved Telugu train answer and the 15-minute follow-up option.");
      await page.getByRole("button", { name: /Mark done/ }).click();
      await page.locator("#history").click();
      await status.filter({ hasText: "Completed" }).waitFor();
      await page.reload();
      await page.locator("#history").click();
      await status.filter({ hasText: "Completed" }).waitFor();
      await page.goto(url + "/report.html");
      await page.locator("#report").waitFor();
      const snapshot = await page.locator("#lead").innerText();
      const saved = JSON.parse(await readFile(new URL("../public/report.json", import.meta.url), "utf8")) as {
        day: string;
        all: { right: number };
        calls: unknown[];
      };
      assert.ok(snapshot.includes(saved.day) && snapshot.includes(saved.all.right + " right"));
      assert.equal(await page.locator("#calls details").count(), saved.calls.length);
      assert.deepEqual(errors, []);
      console.log("Browser rang in " + (elapsed / 1000).toFixed(1) + "s. Answer, completion and history verified.");
    } finally {
      await browser.close();
    }
  } finally {
    if (app.exitCode === null) app.kill();
    await exited;
  }
} finally {
  await rm(tmp, { recursive: true, force: true });
}
