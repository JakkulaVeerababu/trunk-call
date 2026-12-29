import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { chromium } from "playwright";
import { observed } from "../src/outcomes.ts";

const row = {
  channel: "Handset",
  language: "Hindi",
  task: "Market comparison",
  result: "Independent",
  ring: "Not requested",
  checked: "Matches",
  seconds: "5",
  publicConsent: true,
  audibleSeconds: "1.5",
  confirmation: "Confirmed",
  dropStage: "Not recorded",
  receiptPaise: 350,
};
const cohort = Array.from({ length: 5 }, (_, i) => ({ ...row, audibleSeconds: String(i), receiptPaise: 350 + i }));

test("field reports keep audible response and completion distinct from callback and expense", () => {
  const data = observed([
    ...cohort,
    {
      ...row,
      result: "Disconnected",
      audibleSeconds: "",
      seconds: "",
      confirmation: "Not confirmed",
      dropStage: "Before audio",
      receiptPaise: null,
    },
  ]);
  assert.ok(data.published);
  assert.deepEqual(data.observations, {
    attempts: 6,
    heard: 5,
    medianAudible: 2,
    confirmed: 5,
    asked: 6,
    dropoffs: 1,
    beforeAudio: 1,
    billed: 5,
    meanReceiptPaise: 352,
  });
  assert.equal(data.acknowledged, 0);
  assert.equal(data.median, 5);
  assert.doesNotMatch(JSON.stringify(data), /Hindi|Handset|comparison|receiptPaise/);
  const few = observed([
    ...cohort.slice(1),
    { ...row, audibleSeconds: "", receiptPaise: null, confirmation: "Not checked" },
  ]);
  assert.ok(few.published);
  assert.equal(few.observations?.confirmed, null);
  assert.equal(few.observations?.medianAudible, null);
  assert.equal(few.observations?.meanReceiptPaise, null);
  for (const invalid of [
    { receiptPaise: 0.1 },
    { receiptPaise: "1" },
    { receiptPaise: -1 },
    { audibleSeconds: "5.1" },
    { confirmation: "Not confirmed" },
    { result: "Disconnected" },
    { dropStage: "Before audio" },
    { receipt: "private" },
  ])
    assert.throws(() => observed([...cohort, { ...row, ...invalid }]));
});

test("field clock requires consent and keeps itemised charges separate from simulated trials", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 320, height: 760 } });
  page.setDefaultTimeout(6000);
  const writes: string[] = [];
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "GET") writes.push(request.method());
    const url = new URL(request.url());
    if (
      url.origin !== "http://localhost:8825" ||
      !/^\/(?:field\.(?:html|js)|theme\.js|(?:visit|type|site)\.css|illustrations\/[\w-]+\.(?:svg|jpg))$/.test(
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
  await page.goto("http://localhost:8825/field.html");
  assert.ok(await page.isDisabled("#start-clock"));
  await page.check("#consent");
  await page.click("#start-clock");
  await page.click("#mark-audio");
  assert.ok(await page.isDisabled("#mark-audio"));
  await page.click("#mark-useful");
  await page.selectOption("#result", "Independent");
  await page.selectOption("#confirmation", "Confirmed");
  await page.fill("#receipt", "1.95");
  await page.check("#public-consent");
  await page.click("#trial button");
  assert.ok(await page.isDisabled("#review-export"));
  await page.check("#receipt-verified");
  await page.click("#trial button");
  const download = page.waitForEvent("download");
  await page.click("#review-export");
  const records = JSON.parse(await readFile(await (await download).path(), "utf8"));
  assert.equal(records.length, 1);
  const [entry] = records;
  assert.equal(entry.receiptPaise, 195);
  assert.equal(entry.confirmation, "Confirmed");
  assert.notEqual(entry.audibleSeconds, "");
  assert.ok(Number(entry.audibleSeconds) <= Number(entry.seconds));
  assert.deepEqual(observed(records), { published: false });
  assert.equal(await page.inputValue("#seconds"), "");
  assert.ok(await page.isDisabled("#start-clock"));
  await page.selectOption("#channel", "Free practice");
  assert.ok(await page.isDisabled("#receipt"));
  assert.ok(await page.isDisabled("#public-consent"));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(writes, []);
});
