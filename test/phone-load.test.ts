import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { type TestContext, test } from "node:test";
import { setImmediate as nextLoop } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import type { CallEvent } from "../src/call.ts";
import { Exchange } from "../src/exchange.ts";
import { PhoneDesk } from "../src/phone.ts";
import { CALLBACK_ONLY } from "../src/phone-time.ts";
import { currentSchedule, JsonFile, scheduleFile } from "../src/store.ts";
import { Keeper, type Owner, type Watch } from "../src/watch.ts";
import { WHOLE } from "./pace.ts";

const owner = (n: number): Owner => ({ kind: "phone", id: "+91600000" + String(n).padStart(4, "0") });

function offline(t: TestContext) {
  const requests = t.mock.method(globalThis, "fetch", () => {
    throw Error("No external service in a load test");
  });
  t.after(() => assert.equal(requests.mock.callCount(), 0));
}

test("36 simultaneous phone sessions share only their own transport retries, lookups and replies", async (t) => {
  offline(t);
  const callers = Array.from({ length: 36 }, (_, i) => ({
    interaction_id: "conversation-" + i,
    caller: owner(i).id,
    language: "en",
    words: "When does my train leave?",
  }));
  const sessions = new Map<string, (event: CallEvent) => void>();
  const turns: string[] = [];
  const make = ((_: unknown, emit: (event: CallEvent) => void, _exchange: Exchange, who: Owner) => {
    assert.ok(!sessions.has(who.id));
    sessions.set(who.id, emit);
    return {
      heard: () => turns.push(who.id),
      waitingForCaller: () => false,
      working: () => false,
      delivered: () => {},
      end: () => emit({ type: "ended", reason: "Finished" }),
    };
  }) as never;
  const line = new PhoneDesk(new Exchange(null, async () => false), callers.length, make);
  line.pace = WHOLE;
  const first = callers.map((body) => line.turn(body));
  await nextLoop();
  const retries = callers.map((body) => Promise.all([line.turn({ ...body }), line.turn({ ...body })]));
  const overflow = await line.turn({ ...callers[0], interaction_id: "extra", caller: owner(99).id });
  assert.match(overflow.say, /busy/);
  assert.equal(sessions.size, callers.length);
  // Resolve the speakers in reverse order. All questions use the exact same words.
  for (const { caller } of callers.toReversed()) {
    const emit = sessions.get(caller)!;
    emit({ type: "operator", text: "Checking " + caller });
    emit({ type: "task", goal: "Train timetable", state: "started" });
  }
  await Promise.all(
    callers.map(async ({ caller }, i) => {
      const expected = { status: "working", say: "Checking " + caller };
      assert.deepEqual(await first[i], expected);
      assert.deepEqual(await retries[i], [expected, expected]);
    }),
  );
  assert.deepEqual(turns.toSorted(), callers.map((body) => body.caller).toSorted());
  const waiting = callers.map((body) => line.wait(body));
  for (let i = 0; i < callers.length; i++) {
    const { caller } = callers[(i * 7) % callers.length]!;
    const emit = sessions.get(caller)!;
    emit({ type: "task", goal: "Train timetable", state: "done" });
    emit({ type: "operator", text: "Your train " + caller });
    if (i % 5 === 0) await nextLoop();
  }
  await Promise.all(
    callers.map(async (body, i) => {
      assert.deepEqual(await waiting[i], { say: "Your train " + body.caller, status: "listening" });
      // A switched caller must not inherit the previous owner's conversation.
      const other = callers[(i + 1) % callers.length]!;
      const wrong = await line.turn({ ...body, caller: other.caller, words: "Read it again." });
      assert.equal(wrong.status, "ended");
      assert.doesNotMatch(wrong.say, /Your train/);
      assert.deepEqual(await line.wait(body), { status: "ended", say: "" });
    }),
  );
  assert.equal(turns.length, callers.length);
});

test("24 one-shot callbacks survive a restart during dial and duplicate delivery webhooks", async (t) => {
  offline(t);
  const folder = await mkdtemp(join(tmpdir(), "trunk-call-load-"));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const dir = pathToFileURL(folder + sep);
  let now = Date.parse("2026-12-27T06:00:00Z");
  const attempts: string[] = [];
  const pending = Promise.withResolvers<boolean>();
  const restart = async () => {
    // Only this keeper's next load is redirected. Each restart opens a new
    // revision of the real SQLite store, isolated from the project's data.
    const store = scheduleFile<Watch[]>("watches.json", dir);
    t.mock.method(
      JsonFile.prototype,
      "load",
      function (this: JsonFile<Watch[]>) {
        this.healthy = store.healthy.bind(store);
        this.saveChecked = store.saveChecked.bind(store);
        return store.load([]);
      },
      { times: 1 },
    );
    const keeper = new Keeper({
      file: null,
      now: () => now,
      afford: () => true,
      words: async (text) => text,
      ring: async (job) => {
        attempts.push(job.id);
        if (attempts.length === 1) return pending.promise;
        job.deliveryAttempt = "attempt-" + job.id;
        await nextLoop();
        return true;
      },
    });
    await keeper.loaded;
    return keeper;
  };
  const first = await restart();
  const jobs = Array.from({ length: 24 }, (_, i) => {
    const item = first.add({
      owner: owner(i),
      language: "en",
      kind: "reminder",
      about: CALLBACK_ONLY,
      nextAt: now + 60000,
    });
    assert.ok(item);
    return item;
  });
  now += 60000;
  const inFlight = first.tick();
  await t.waitFor(() => assert.equal(attempts.length, 1), { timeout: 10000 });
  const reserved = (currentSchedule(dir) as Watch[]).find((w) => w.id === attempts[0]);
  assert.equal(reserved?.rings, 1);
  assert.ok(reserved.nextAt > now);
  // Simulate losing the provider's response before any confirmation.
  const second = await restart();
  await Promise.all(jobs.map(() => second.tick()));
  pending.resolve(true);
  await inFlight;
  assert.equal(first.healthy(), false, "the stale writer cannot overwrite newer reservations");
  assert.deepEqual(attempts.toSorted(), jobs.map((j) => j.id).toSorted());
  for (const [i, job] of jobs.entries()) {
    assert.equal(second.pickUp(job.id, owner((i + 1) % jobs.length)), null);
    if (job.id === reserved.id) continue;
    second.carrierReport(job.id, job.owner, "old-attempt", "connected", 10, true);
    assert.equal(second.history(job.owner)[0]?.state, "ringing");
    second.carrierReport(job.id, job.owner, "attempt-" + job.id, "connected", 10, true);
  }
  assert.ok(await second.flush());
  const final = await restart();
  now += 21 * 60000;
  await Promise.all(jobs.map(() => final.tick()));
  for (const job of jobs) {
    if (job.id === reserved.id) {
      assert.equal(final.history(job.owner)[0]?.state, "ended");
      continue;
    }
    final.carrierReport(job.id, job.owner, "attempt-" + job.id, "connected", 10, true);
    const history = final.history(job.owner);
    assert.deepEqual(
      history.map((w) => w.id),
      [job.id],
    );
    const [row] = history;
    assert.equal(row?.state, "delivered");
    assert.equal(row.rings, 1);
    assert.equal(row.events.filter((e) => e.note === "Phone connected").length, 1);
    assert.equal(row.events.filter((e) => e.note === "Recipient acknowledged update").length, 1);
  }
  assert.equal(attempts.length, jobs.length);
});
