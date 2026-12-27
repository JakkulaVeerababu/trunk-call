import assert from "node:assert/strict";
import { test } from "node:test";
import { Budget } from "../src/budget.ts";
import { dayLimits } from "../src/day-limits.ts";
import { inIndia, isoDay } from "../src/when.ts";

test("one-day public capacity starts and ends exactly at IST midnight without restarting", () => {
  const override = "2026-12-29,25,100";
  let now = inIndia("2026-12-29", "00:00")! - 1;
  const today = () => isoDay(now);
  const rate = () => dayLimits(today(), override)?.perHour ?? 5;
  const web = new Budget({ today, limit: (d) => dayLimits(d, override)?.rupees ?? 30 });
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
