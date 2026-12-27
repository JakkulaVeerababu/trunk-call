import assert from "node:assert/strict";
import test from "node:test";
import { taskAction } from "../src/task-actions.ts";
import { Keeper, type Owner } from "../src/watch.ts";
import { inIndia } from "../src/when.ts";

const owner: Owner = { kind: "browser", id: "ours" };
const other: Owner = { kind: "browser", id: "theirs" };
const hour = 3600000;
const day = 24 * hour;
test("a browser-only routine needs explicit consent and at most seven scheduled deliveries, even with no budget", async () => {
  let now = inIndia("2026-12-26", "13:00")!;
  let rings = 0,
    paid = 0;
  const keeper = new Keeper({
    now: () => now,
    file: null,
    afford: () => false,
    ring: async () => {
      rings++;
      return true;
    },
    words: async () => {
      paid++;
      return "no";
    },
  });
  await keeper.loaded;
  const request = { type: "daily_routine", time: "14:00", routine: 1, language: "te", consent: true };
  const send = (changes = {}) => taskAction(keeper, owner, { ...request, ...changes }, new Map(), now);
  for (const bad of [{ consent: false }, { consent: 1 }, { routine: 99 }, { time: "24:20" }, { time: "-1:35" }])
    assert.equal(send(bad).ok, false);
  assert.equal(send().ok, true);
  assert.equal(send().ok, false);
  const watch = keeper.of(owner)[0]!;
  assert.equal(watch.due, now + hour);
  now += hour;
  for (let i = 0; i < 7; i++) {
    await keeper.tick();
    assert.equal(rings, i + 1);
    assert.equal(taskAction(keeper, other, { type: "answer_demo", id: watch.id }, new Map(), now).ok, false);
    assert.equal(taskAction(keeper, owner, { type: "answer_demo", id: watch.id }, new Map(), now).ok, true);
    now += day;
  }
  await keeper.tick();
  assert.equal(rings, 7);
  assert.equal(keeper.of(owner).length, 0);
  assert.equal(paid, 0);
});
test("pause is owned, reversible and bounded. No background work while paused", async () => {
  let now = inIndia("2026-12-26", "08:00")!;
  let rings = 0;
  const keeper = new Keeper({
    now: () => now,
    file: null,
    ring: async () => {
      rings++;
      return true;
    },
  });
  await keeper.loaded;
  const watch = keeper.add({ kind: "daily", owner, about: "Weather", language: "en", time: "08:05", routine: true })!;
  assert.equal(keeper.pause(watch.id, other), false);
  assert.equal(keeper.pause(watch.id, owner), true);
  now += 6 * 60000;
  await keeper.tick();
  assert.equal(rings, 0);
  assert.equal(keeper.pause(watch.id, owner, true), true);
  await keeper.tick();
  assert.equal(rings, 1);
  assert.ok(keeper.pickUp(watch.id, owner));
  assert.equal(keeper.pause(watch.id, owner), true);
  now += day;
  await keeper.tick();
  assert.equal(rings, 2);
  assert.equal(keeper.history(owner)[0]?.pausedUntil, undefined);
  assert.ok(keeper.cancel(watch.id, owner));
  assert.equal(keeper.pause(watch.id, owner, true), false);
});
