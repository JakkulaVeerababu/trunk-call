import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { type TestContext, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { Cooperative, DeskError } from "../src/cooperative-store.ts";
import { inIndia } from "../src/when.ts";

const first = "2026-12-27",
  last = "2026-12-28",
  closed = "2026-12-29";
const proposal = { start: first, end: last, proposed: 4, unit: "request", pricePaise: 250 };
const trial = { date: first, decision: "trial", consent: true };
const payment = { date: first, receivedPaise: 900, reviewed: true, consent: true };
const ticket = { topic: "Transport", note: "Review local truck", consent: true };

function fixture(t: TestContext) {
  let now = inIndia(first, "15:10")!;
  const desk = new Cooperative(":memory:", () => now);
  t.after(() => desk.close());
  const group = desk.administer("create", "alpha", "Test group", "3");
  const admin = group.token!,
    member = desk.administer("member", "alpha").token!;
  const other = desk.administer("create", "beta", "Other group", "10").token!;
  const submit = (token: string, action: string, fields: object = {}) =>
    desk.action(token, { action, nonce: randomUUID(), ...fields });
  const report = () => desk.action(admin, { action: "view" }).sponsor!;
  const pilot = () => report().pilot!;
  const ref = () => ({ pilotId: pilot().id, revision: pilot().revision });
  const update = (action: string, fields: object) => submit(admin, action, { ...ref(), ...fields });
  return {
    desk,
    admin,
    member,
    other,
    submit,
    report,
    pilot,
    ref,
    update,
    day: (date: string) => {
      now = inIndia(date, "00:00")!;
    },
  };
}

test("coordinator-only pilot blocks cross-desk changes and exports no personal details", (t) => {
  const { desk, admin, member, other, submit, report, pilot, ref, update } = fixture(t);
  assert.equal(report().pilot, null);
  const denied = (e: unknown) => e instanceof DeskError && e.status === 403;
  assert.throws(() => submit(member, "pilotPlan", proposal), denied);
  const nonce = randomUUID();
  submit(admin, "pilotPlan", { ...proposal, nonce });
  const id = pilot().id;
  submit(admin, "pilotPlan", { ...proposal, nonce });
  assert.equal(pilot().id, id);
  assert.throws(() => submit(admin, "pilotPlan", proposal), DeskError);
  assert.throws(() => submit(other, "pilotResponse", { ...ref(), ...trial }), DeskError);
  assert.throws(() => submit(member, "pilotResponse", { ...ref(), ...trial }), denied);
  assert.throws(() => submit(member, "pilotPayment", { ...ref(), ...payment }), denied);
  assert.throws(() => submit(member, "pilotErase", { ...ref(), confirm: true }), denied);
  assert.throws(() => update("pilotResponse", { ...trial, contact: "Do not store" }), DeskError);
  assert.throws(() => update("pilotPayment", { ...payment, note: "Do not store" }), DeskError);
  assert.equal("sponsor" in desk.action(member, { action: "view" }), false);
  assert.equal(desk.action(other, { action: "view" }).sponsor!.pilot, null);
  assert.deepEqual(pilot().review.plan.responses, []);
  assert.equal(pilot().review.plan.payment, undefined);
  assert.equal(report().requests, 0);
  assert.equal(report().remaining, 3);
  submit(member, "request", ticket);
  const snapshot = JSON.stringify(pilot().review);
  for (const word of [
    admin,
    member,
    id,
    "Review local truck",
    "Test group",
    "bulletin",
    "account",
    "member",
    "contact",
  ])
    assert.ok(!snapshot.includes(word));
});

test("pilot validates IST dates, prospective launch, integer prices, capacity and total ceiling", (t) => {
  const { submit, admin, member, pilot, day, report } = fixture(t);
  for (const patch of [
    { start: "2026-12-26" },
    { end: "2026-12-32" },
    { start: "2026-12-28", end: first },
    { end: "2027-01-24" },
    { start: "2027-02-01", end: "2027-02-03" },
    { unit: "users" },
    { proposed: 0 },
    { proposed: 7 },
    { proposed: 1.2 },
    { pricePaise: 0 },
    { pricePaise: 0.5 },
    { pricePaise: 25_000_001 },
    { partner: "No names" },
    { proposed: "2" },
  ])
    assert.throws(() => submit(admin, "pilotPlan", { ...proposal, ...patch }), DeskError);
  submit(member, "request", ticket);
  assert.equal(report().earliest, last);
  assert.throws(() => submit(admin, "pilotPlan", proposal), DeskError);
  submit(admin, "pilotPlan", { ...proposal, start: last, end: last, unit: "period", proposed: 3 });
  assert.equal(pilot().review.phase, "planned");
  assert.equal(pilot().review.requests, 0);
  day(last);
  assert.equal(pilot().review.phase, "active");
  assert.equal(pilot().review.proposedPaise, 250);
  assert.equal(pilot().review.plan.capacity, 3);
  day(closed);
  assert.equal(pilot().review.phase, "closed");
  assert.equal(pilot().review.modeledPaise, null);
});

test("trial permission, renewal interest, and reviewed payment remain distinct and stale tabs cannot overwrite responses", (t) => {
  const { submit, admin, member, pilot, update, day, ref } = fixture(t);
  submit(admin, "pilotPlan", proposal);
  const stale = ref();
  assert.throws(() => update("pilotPayment", payment), DeskError);
  for (const patch of [
    { decision: "paid" },
    { decision: "renew" },
    { date: last },
    { date: "2026-12-26" },
    { consent: false },
    { consent: "yes" },
  ])
    assert.throws(() => update("pilotResponse", { ...trial, ...patch }), DeskError);
  update("pilotResponse", trial);
  assert.throws(() => submit(admin, "pilotResponse", { ...stale, ...trial, decision: "declined" }), DeskError);
  assert.throws(() => update("pilotResponse", trial), DeskError);
  assert.equal(pilot().review.plan.payment, undefined);
  for (const patch of [
    { receivedPaise: 0 },
    { receivedPaise: 1001 },
    { receivedPaise: 40.2 },
    { reviewed: false },
    { consent: false },
    { date: last },
  ])
    assert.throws(() => update("pilotPayment", { ...payment, ...patch }), DeskError);
  update("pilotPayment", payment);
  assert.throws(() => update("pilotPayment", payment), DeskError);
  assert.equal(pilot().review.plan.payment?.receivedPaise, 900);
  assert.equal(pilot().review.paymentDifferencePaise, null);
  submit(member, "request", ticket);
  day(last);
  assert.throws(() => update("pilotResponse", { ...trial, decision: "renew", date: last }), DeskError);
  day(closed);
  update("pilotResponse", { ...trial, decision: "renew", date: closed });
  assert.deepEqual(
    pilot().review.plan.responses.map((r) => r.decision),
    ["trial", "renew"],
  );
  assert.equal(pilot().review.plan.payment?.receivedPaise, 900);
  assert.throws(() => update("pilotResponse", { ...trial, date: first, decision: "declined" }), DeskError);
  assert.throws(() => update("pilotErase", { confirm: false }), DeskError);
  update("pilotErase", { confirm: true });
  assert.equal(pilot(), null);
});

test("only a fully costed closed pilot compares usage with price and money actually received", (t) => {
  const { desk, submit, admin, member, pilot, update, day, report } = fixture(t);
  submit(admin, "pilotPlan", { ...proposal, proposed: 1 });
  update("pilotResponse", trial);
  update("pilotPayment", { ...payment, receivedPaise: 200 });
  submit(member, "request", ticket);
  day(last);
  desk.administer("allocation", "alpha", first, "0");
  assert.equal(pilot().review.modeledPaise, null);
  submit(member, "request", ticket);
  day(closed);
  submit(member, "request", ticket);
  const partial = pilot().review;
  assert.deepEqual(
    [partial.requests, partial.covered, partial.assignedPaise, partial.modeledPaise, partial.paymentDifferencePaise],
    [2, 1, 0, null, null],
  );
  desk.administer("allocation", "alpha", last, "225");
  const full = pilot().review;
  assert.deepEqual(
    [
      full.requests,
      full.covered,
      full.assignedPaise,
      full.unitCostPaise,
      full.modeledPaise,
      full.modeledDifferencePaise,
      full.paymentDifferencePaise,
    ],
    [2, 2, 225, 113, 250, 25, -25],
  );
  assert.equal(report().requests, 3);
  day("2027-01-25");
  assert.equal(pilot().review.covered, 2);
  day("2027-01-26");
  assert.equal(pilot(), null);
});

test("flat fees, incomplete evidence, conditional interest, and response limits do not fabricate revenue", (t) => {
  const { desk, submit, admin, member, pilot, update, day } = fixture(t);
  submit(admin, "pilotPlan", { ...proposal, unit: "period" });
  for (let i = 0; i < 10; i++) update("pilotResponse", { ...trial, decision: i % 2 ? "declined" : "considering" });
  assert.throws(() => update("pilotResponse", trial), DeskError);
  assert.throws(() => update("pilotPayment", payment), DeskError);
  submit(member, "request", ticket);
  submit(member, "request", ticket);
  day(closed);
  desk.administer("allocation", "alpha", first, "300");
  const result = pilot().review;
  assert.deepEqual(
    [result.modeledPaise, result.modeledDifferencePaise, result.paymentDifferencePaise],
    [250, -50, null],
  );
  assert.equal(result.plan.payment, undefined);
});

test("coordinator records and locally exports a proposal, then sign-out clears it for a member", async (t) => {
  const { desk, admin, member } = fixture(t);
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: "block", reducedMotion: "reduce" });
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  const origin = "http://localhost:8831";
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.origin !== origin) {
      errors.push("unexpected network");
      return route.abort();
    }
    if (url.pathname === "/api/cooperative" && req.method() === "POST") {
      const auth = req.headers().authorization?.slice(7) ?? "";
      return route.fulfill({ json: desk.action(auth, req.postDataJSON()) });
    }
    if (
      !/^\/(cooperative\.(html|js|css)|theme\.js|(visit|type|site)\.css|illustrations\/[\w-]+\.(svg|jpg)|fonts\/[\w-]+\.woff2)$/.test(
        url.pathname,
      )
    ) {
      errors.push(url.pathname);
      return route.abort();
    }
    return route.fulfill({ path: fileURLToPath(new URL("../public" + url.pathname, import.meta.url)) });
  });
  await page.goto(origin + "/cooperative.html");
  const login = async (key: string) => {
    await page.fill("#code", key);
    await page.click("#login button");
    await page.waitForSelector("#desk:visible");
  };
  await login(admin);
  await page.click('[data-page="sponsor"]');
  await page.fill('[name="start"]', first);
  await page.fill('[name="end"]', last);
  await page.selectOption('[name="unit"]', "request");
  await page.fill('[name="proposed"]', "4");
  await page.fill('[name="pricePaise"]', "2.50");
  assert.match(await page.innerText("#content"), /Proposed total ₹10/);
  await page.getByText("Save proposal", { exact: true }).click();
  await page.waitForSelector('[name="decision"]');
  assert.match(await page.innerText("#content"), /No partner response recorded.*No payment reported/s);
  await page.selectOption('[name="decision"]', "trial");
  await page.fill('[name="date"]', first);
  await page.check('[name="consent"]');
  await page.getByText("Record response", { exact: true }).click();
  await page.click(".pilot summary");
  const form = page.locator(".pilot details");
  await form.locator('[name="receivedPaise"]').fill("9.50");
  await form.locator('[name="date"]').fill(first);
  await form.locator('[name="reviewed"]').check();
  await form.locator('[name="consent"]').check();
  await form.getByText("Record payment report", { exact: true }).click();
  await page.waitForSelector("text=Payment reported · ₹9.5");
  for (const width of [320, 390, 768, 1200]) {
    await page.setViewportSize({ width, height: 850 });
    // The rules for the new width apply from the next frame.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      "overflow at " + width,
    );
  }
  const download = page.waitForEvent("download");
  await page.getByText("Download private JSON", { exact: true }).click();
  const stream = await (await download).createReadStream();
  let raw = "";
  for await (const chunk of stream) raw += chunk.toString();
  const data = JSON.parse(raw);
  assert.equal(data.review.plan.payment.receivedPaise, 950);
  assert.equal(data.review.plan.responses[0].decision, "trial");
  assert.ok(!raw.includes(admin) && !raw.includes(member));
  assert.doesNotMatch(raw, /Test group|account|bulletin|pilotId|"id"|nonce/);
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  await page.click("#logout");
  await login(member);
  assert.ok(await page.isHidden('[data-page="sponsor"]'));
  assert.doesNotMatch(await page.innerText("#content"), /Payment reported|private pilot|Trial agreement/i);
  assert.deepEqual(errors, []);
});
