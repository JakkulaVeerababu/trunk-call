import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright";
import { createStudy, reviewStudy, sponsorEstimate, validateStudy } from "../public/field.study.js";
import { observed } from "../src/outcomes.ts";

// Entirely synthetic fixtures for testing validation, never published or installed.
function fixture() {
  const sample = createStudy();
  for (const p of sample.people)
    for (const [index, trial] of p.trials.entries()) {
      const callback = index === 2;
      trial.observation = {
        channel: callback ? "Handset" : "Live web",
        language: "Telugu",
        task: trial.task,
        result: "Independent",
        ring: callback ? "Acknowledged" : "Not requested",
        seconds: "10",
        checked: callback ? "Not applicable" : "Matches",
        audibleSeconds: "1",
        confirmation: "Confirmed",
        dropStage: "Not recorded",
        receiptPaise: null,
        consent: true,
        callConsent: callback,
        teachBack: "Understood",
        math: callback ? "Not applicable" : "Correct",
      };
    }
  return sample;
}

test("private study has ten random participants and thirty task-specific IDs, no public path and no fabricated results", () => {
  const a = createStudy(),
    b = createStudy();
  const identifiers = (study: typeof a) => [
    study.id,
    ...study.people.flatMap((p) => [p.id, ...p.trials.map((t) => t.id)]),
  ];
  assert.equal(new Set([...identifiers(a), ...identifiers(b)]).size, 82);
  assert.equal(reviewStudy(a).recorded, 0);
  assert.equal(reviewStudy(a).assessment, "Incomplete");
  assert.throws(() => observed(a));
  assert.throws(() => observed(a.people));
  const sample = fixture();
  const report = reviewStudy(sample);
  assert.equal(report.assessment, "All internal targets met");
  assert.equal(report.allThree, 10);
  assert.ok(identifiers(sample).every((id) => !JSON.stringify(report).includes(id)));
  assert.throws(() => observed(sample.people.flatMap((p) => p.trials.map((t) => t.observation))));
  sample.people[0]!.withdrawn = true;
  assert.throws(() => validateStudy(sample));
  sample.people[0]!.trials.forEach((trial) => (trial.observation = null));
  assert.equal(reviewStudy(sample).assessment, "Incomplete");
  assert.equal(reviewStudy(sample).withdrawn, 1);
});

test("strictly above 90% independent and teach-back, above 95% confirmed callback and no financial errors", () => {
  const study = fixture();
  for (let i = 0; i < 2; i++)
    Object.assign(study.people[i]!.trials[0]!.observation!, { result: "With help", teachBack: "Did not understand" });
  assert.equal(reviewStudy(study).assessment, "All internal targets met");
  Object.assign(study.people[2]!.trials[2]!.observation!, {
    result: "Disconnected",
    ring: "Answered",
    confirmation: "Not confirmed",
    teachBack: "Not observed",
    seconds: "",
    dropStage: "During callback",
  });
  const report = reviewStudy(study);
  assert.equal(report.goals.independent.status, "Missed");
  assert.equal(report.goals.understood.status, "Missed");
  assert.equal(report.goals.handsetReceipts.count, 9);
  assert.equal(report.goals.handsetReceipts.status, "Missed");
  const charge = study.people[3]!.trials[0]!.observation!;
  Object.assign(charge, { result: "Incorrect", math: "Error", confirmation: "Not confirmed" });
  assert.equal(reviewStudy(study).goals.calculationErrors.status, "Missed");
  charge.math = "Not checked";
  assert.equal(reviewStudy(study).goals.calculationErrors.status, "Insufficient evidence");
  assert.notEqual(reviewStudy(study).assessment, "All internal targets met");
});

test("private sponsor planning includes failed costs, requires complete evidence and rounds once", () => {
  const sample = fixture();
  assert.equal(sponsorEstimate(sample, 5, 100), null);
  const rows = sample.people.flatMap((p) => p.trials.map((t) => t.observation!));
  rows.forEach((r) => {
    r.receiptPaise = 100;
  });
  Object.assign(rows[2]!, { result: "Incorrect", confirmation: "Not confirmed", teachBack: "Did not understand" });
  const result = reviewStudy(sample);
  assert.equal(result.goals.handsetReceipts.count, 9);
  assert.equal(result.impact.usefulReply.timed, 29);
  assert.equal(result.impact.callbacks?.perCompletionPaise, 111);
  assert.deepEqual(sponsorEstimate(sample, 10, 1000), { projectedPaise: 1035, remainingPaise: -35 });
  assert.throws(() => sponsorEstimate(sample, 0.1, 100));
  assert.throws(() => sponsorEstimate(sample, 2, -1));
  sample.people[0]!.trials[0]!.observation = null;
  assert.equal(sponsorEstimate(sample, 10, 1000), null);
});
test("first useful reply requires 24 positive measured intervals and includes slow replies", () => {
  const sample = fixture();
  const rows = sample.people.flatMap((p) => p.trials.map((t) => t.observation!));
  rows.slice(0, 6).forEach((row) => (row.seconds = ""));
  assert.equal(reviewStudy(sample).goals.usefulReply.status, "Met");
  rows.slice(17).forEach((row) => (row.seconds = "10.1"));
  assert.equal(reviewStudy(sample).goals.usefulReply.status, "Missed");
  rows[6]!.seconds = "";
  assert.equal(reviewStudy(sample).goals.usefulReply.status, "Insufficient evidence");
  assert.equal(reviewStudy(sample).goals.usefulReply.medianSeconds, null);
});

test("study rejects duplicate and unexpected identifiers, personal fields, missing consent and simulated receipts", () => {
  const sample = fixture();
  for (const patch of [
    { consent: false },
    { callConsent: false },
    { phone: "private" },
    { channel: "Free practice" },
    { channel: "Live web" },
    { ring: "Answered" },
    { task: "Market comparison" },
    { seconds: "-1" },
    { math: "Correct" },
    { receiptPaise: -1 },
    { publicConsent: true },
  ]) {
    const modified = structuredClone(sample);
    Object.assign(modified.people[0]!.trials[2]!.observation!, patch);
    assert.throws(() => reviewStudy(modified));
  }
  const p = sample.people[1]!;
  p.trials[0]!.id = p.id;
  assert.throws(() => validateStudy(sample));
  p.trials[0]!.id = "someones-name";
  assert.throws(() => validateStudy(sample));
  p.trials.length = 2;
  assert.throws(() => validateStudy(sample));
});

test("CLI reviews only the anonymous aggregates in a private file, and rejects study input to the publication mode", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "tc-review-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "private.json");
  const sample = fixture();
  await writeFile(file, JSON.stringify(sample));
  const cli = (flag: string) =>
    execFileSync(process.execPath, ["scripts/field-cohort.ts", flag, file], { encoding: "utf8", stdio: "pipe" });
  assert.deepEqual(JSON.parse(cli("--pilot")), reviewStudy(sample));
  assert.throws(() => cli("--reviewed"));
  await writeFile(file, "PRIVATE");
  assert.throws(
    () => cli("--pilot"),
    (error) => !String(error).includes("PRIVATE"),
  );
});

test("observer can log a failed attempt, complete three trials, save, resume and withdraw without uploads", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 320, height: 760 } });
  page.setDefaultTimeout(6000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "GET") errors.push(request.method());
    const url = new URL(request.url());
    if (
      url.origin !== "http://localhost:8825" ||
      !/^\/(?:field\.(?:html|js|study\.js)|theme\.js|(?:visit|type|site)\.css|illustrations\/[\w-]+\.(?:svg|jpg))$/.test(
        url.pathname,
      )
    )
      return route.abort();
    const type = url.pathname.endsWith("js")
      ? "text/javascript"
      : url.pathname.endsWith("css")
        ? "text/css"
        : "text/html";
    return route.fulfill({
      body: await readFile(new URL("../public" + url.pathname, import.meta.url)),
      contentType: type + ";charset=utf-8",
    });
  });
  await page.goto("http://localhost:8825/field.html#participate");
  assert.equal(await page.isVisible("#volunteer-reply"), true);
  await page.click("#volunteer-reply");
  assert.match(await page.innerText("#private-reply"), /how to withdraw/);
  await page.click("#sponsor-reply");
  assert.match(await page.innerText("#private-reply"), /spending limit/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.click('#participate a[href="#study-setup"]');
  await page.waitForSelector("#new-study:visible");
  await page.click("#new-study");
  await page.waitForSelector("#study-code:visible");
  assert.match(await page.innerText("#study-code"), /^Trial ID · [a-f0-9]{8}$/);
  assert.ok(await page.evaluate(() => document.querySelector("#protocol-task")!.getBoundingClientRect().width > 200));
  await page.waitForSelector("#study-active");
  assert.equal(await page.locator("#person option").count(), 10);
  assert.equal(await page.locator("#protocol-task option").count(), 3);
  assert.equal(await page.isVisible("#review-export"), false);
  assert.equal(await page.isVisible("#public-consent"), false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.check("#consent");
  await page.selectOption("#result", "Independent");
  await page.click("#trial button");
  assert.equal(await page.innerText("#study-progress"), "0 / 30");
  await page.selectOption("#confirmation", "Confirmed");
  await page.selectOption("#teach-back", "Understood");
  await page.selectOption("#math", "Correct");
  await page.selectOption("#checked", "Matches");
  await page.click("#trial button");
  assert.equal(await page.inputValue("#task"), "Buyer pickup");
  assert.equal(await page.isChecked("#consent"), false);
  await page.check("#consent");
  await page.selectOption("#result", "Unanswered");
  await page.selectOption("#math", "No calculation");
  await page.click("#trial button");
  assert.equal(await page.inputValue("#task"), "Handset callback");
  assert.equal(await page.isDisabled("#channel"), true);
  await page.check("#consent");
  assert.equal(await page.isDisabled("#start-clock"), true);
  await page.check("#call-consent");
  await page.selectOption("#ring", "Rang, no answer");
  await page.selectOption("#result", "Unanswered");
  await page.click("#trial button");
  assert.equal(await page.innerText("#study-progress"), "3 / 30");
  await page.click("#sponsor-plan summary");
  assert.match(await page.innerText("#sponsor-projection"), /Waiting for 30 observations/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(await page.isVisible("#trial"), false);
  const download = page.waitForEvent("download");
  await page.click("#save-study");
  const file = await (await download).path();
  const exported = validateStudy(JSON.parse(await readFile(file, "utf8")));
  assert.equal(reviewStudy(exported).allThree, 1);
  assert.equal(reviewStudy(exported).goals.handsetReceipts.count, 0);
  await page.reload();
  await page.waitForSelector("#resume-study:visible");
  await page.setInputFiles("#resume-study", file);
  await page.waitForSelector("#study-active");
  assert.equal(await page.innerText("#study-progress"), "3 / 30");
  await page.selectOption("#person", { index: 0 });
  page.once("dialog", (dialog) => dialog.accept());
  await page.click("#withdraw-person");
  assert.equal(await page.innerText("#study-progress"), "0 / 30");
  assert.equal(await page.isVisible("#trial"), false);
  assert.deepEqual(errors, []);
});
