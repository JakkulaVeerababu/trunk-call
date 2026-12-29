import assert from "node:assert/strict";
import { test } from "node:test";
import { Budget, budget } from "../src/budget.ts";
import { LETTER_RUPEES, WEB_CALL_RUPEES } from "../src/config.ts";
import { dailyRupees, dayLimits } from "../src/day-limits.ts";
import { Meter } from "../src/meter.ts";
import { inIndia, isoDay } from "../src/when.ts";

test("one-day public capacity starts and ends exactly at IST midnight without restarting", () => {
  const override = "2026-12-29,25,100";
  let now = inIndia("2026-12-29", "00:00")! - 1;
  const today = () => isoDay(now);
  const rate = () => dayLimits(today(), override)?.perHour ?? 5;
  const web = new Budget({ today, limit: (d) => dailyRupees(30, d, override) });
  const phone = new Budget({ today, limit: 100 });
  web.add("web", 30);
  assert.equal(web.reached(), true);
  assert.equal(rate(), 5);
  now++;
  assert.equal(rate(), 25);
  assert.equal(web.spent(), 0);
  web.add("web", 99.99);
  assert.equal(web.reached(), false);
  web.add("web", 0.01);
  assert.equal(web.reached(), true);
  now += 86_400_000 - 1;
  assert.equal(rate(), 25);
  assert.equal(web.reached(), true);
  now++;
  assert.equal(rate(), 5);
  assert.equal(web.reached(), false);
  web.add("web", 30);
  assert.equal(web.reached(), true);
  phone.add("phone", 30);
  assert.equal(phone.reached(), false);
  for (const bad of ["", "2026-12-30,25,0", "2026-12-30,0,100", "2026-12-30,25,100x", "2026-12-30,-1,50"]) {
    assert.equal(dayLimits(today(), bad), undefined);
  }
});

test("unlimited days still record API spend and cannot be capped by an old judging date", () => {
  const day = "2026-12-29";
  const override = "2026-12-29,25,100";
  assert.equal(dailyRupees(0, day, override), 0);
  const before = budget.spent();
  budget.add("speech", 350);
  assert.equal(budget.spent(), before + 350);
  assert.equal(budget.reached(), false);
  assert.equal(budget.canStart(15), true);
  assert.equal(budget.canStart(Number.NaN), false);
});

test("each web call has a fresh ₹15 allowance, independent of standalone uploads", async () => {
  assert.equal(WEB_CALL_RUPEES, 15);
  assert.equal(LETTER_RUPEES, 3);
  let stops = 0;
  for (let i = 1; i <= 2; i++) {
    const meter = new Meter();
    meter.limit(WEB_CALL_RUPEES, () => stops++);
    meter.add("speech", 14.99);
    assert.equal(meter.signal.aborted, false);
    meter.add("speech", 0.01);
    await Promise.resolve();
    assert.equal(meter.signal.aborted, true);
    assert.equal(stops, i);
  }
});
