import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { type BoardAsk, Podium, type Standing } from "../src/operator/leaderboard.ts";
import { Routes } from "../src/operator/routes.ts";
import { FixedLines } from "../src/sarvam/speech.ts";

test("concurrent callers share one fixed phrase, independent of waiter hangups", async () => {
  const store = new FixedLines();
  const audio = "a".repeat(6000);
  let attempts = 0;
  const load = async () => {
    attempts++;
    await pause(10);
    return audio;
  };
  const controller = new AbortController();
  const callers = Array.from({ length: 30 }, () => store.play("greeting", load));
  const interrupted = store.play("greeting", load, controller.signal);
  controller.abort();
  await assert.rejects(interrupted, { name: "AbortError" });
  assert.ok((await Promise.all(callers)).every((x) => x === audio));
  assert.equal(await store.play("greeting", load), audio);
  assert.equal(attempts, 1);
  await store.play("different-language", load);
  assert.equal(attempts, 2);
});

test("a cancelled producer does not break another call and rejected clips are not cached", async () => {
  const store = new FixedLines(),
    controller = new AbortController();
  const producer = store.play(
    "first",
    async () => {
      await pause(100, null, { signal: controller.signal });
      return "bad";
    },
    controller.signal,
  );
  const next = store.play("first", async () => "next");
  controller.abort();
  await assert.rejects(producer, { name: "AbortError" });
  assert.equal(await next, "next");
  await assert.rejects(
    store.play("fail", async () => {
      throw new Error("offline");
    }),
    /offline/,
  );
  assert.equal(await store.play("fail", async () => "retry"), "retry");
  assert.equal(await store.play("fail", async () => "try again"), "try again");
});

test("podium reuse expires after 15 seconds, excludes private searches, failures, old data and screenshots", async () => {
  const store = new Podium(),
    controller = new AbortController();
  let calls = 0,
    now = Date.parse("2026-12-27T10:00:00+05:30");
  const top: BoardAsk = { kind: "top", count: 1 };
  const run = (ask: BoardAsk, old = false, failed = false) =>
    store.read(
      ask,
      controller.signal,
      async (): Promise<Standing> => {
        calls++;
        return failed
          ? { status: "unread", ask }
          : {
              status: "found",
              ask,
              quotes: ["50"],
              image: "pixels",
              old,
              rows: [{ rank: 1, team: "demo", name: "example", points: 50 }],
              updated: "10 AM",
              namesakes: 1,
            };
      },
      () => now,
    );
  await run(top);
  now += 14999;
  const cached = await run(top);
  assert.ok(
    cached.status === "found" && cached.image === "" && "checkedAt" in cached && cached.checkedAt === now - 14999,
  );
  cached.rows[0]!.points = -1;
  const again = await run(top);
  assert.ok(again.status === "found" && again.rows[0]?.points === 50);
  assert.equal(calls, 1);
  now++;
  await run(top, true);
  await run(top, false, true);
  await run(top);
  await run({ kind: "person", name: "example" });
  await run({ kind: "person", name: "example" });
  assert.equal(calls, 6);
  now = Date.parse("2026-12-27T23:59:59+05:30");
  await run(top);
  now += 1500;
  await run(top);
  assert.equal(calls, 8);
  controller.abort();
  await assert.rejects(run(top), { name: "AbortError" });
});

test("a slow lookup emits one spoken cue within 1.5s, a cancelled one stays quiet", async (t) => {
  const slow = (lang: string) => {
    const events: CallEvent[] = [];
    const start = performance.now();
    let cue = 0;
    const call = new Call(
      languageById(lang),
      (e) => {
        events.push(e);
        if (e.type === "operator" && e.passing) cue = performance.now() - start;
      },
      {},
      undefined,
      {
        silent: true,
        requireCallbackConsent: true,
        answer: {
          routes: new Routes(null),
          findTimetable: async (_train, _loader, signal) =>
            new Promise<never>((_, reject) => {
              signal!.addEventListener("abort", () => reject(signal!.reason), { once: true });
            }),
        },
      },
    );
    t.after(() => call.end("Test", false));
    call.heard(
      lang === "te"
        ? "గోదావరి ఎక్స్‌ప్రెస్ విశాఖపట్నం నుంచి ఎన్ని గంటలకు బయలుదేరుతుంది?"
        : lang === "hi"
          ? "गोदावरी एक्सप्रेस विशाखापत्तनम से कितने बजे चलती है?"
          : "When does the Godavari Express leave Visakhapatnam?",
      false,
    );
    return { call, events, cue: () => cue };
  };
  const lines = ["en", "te", "hi"].map(slow);
  const cancelled = slow("en");
  await pause(100);
  cancelled.call.heard("Stop", false);
  await pause(900);
  assert.ok(!cancelled.events.some((e) => e.type === "operator" && e.passing));
  for (const { call, events, cue } of lines) {
    assert.ok(call.working());
    assert.equal(events.filter((e) => e.type === "operator" && e.passing).length, 1);
    assert.ok(cue() > 0 && cue() < 1500);
  }
  t.diagnostic(
    "Time to dispatch the simulated phone reply in ms (en, te, hi) " + lines.map((l) => Math.round(l.cue())).join(", "),
  );
});
