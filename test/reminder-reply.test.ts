import assert from "node:assert/strict";
import { test } from "node:test";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { reminderReply } from "../src/reminder-reply.ts";
import { taskAction } from "../src/task-actions.ts";
import { Keeper, type Owner, type Watch } from "../src/watch.ts";

const wait = 15 * 60000;
const examples = [
  ["en", "Have you done it?", "Not yet.", "Done!"],
  ["hi", "क्या काम हो गया?", "अभी नहीं।", "हो गया"],
  ["te", "పని పూర్తయిందా?", "ఇంకా కాలేదు", "అయింది"],
] as const;

function setup(kind: Owner["kind"], language: string, deadline?: number) {
  let now = Date.UTC(2026, 11, 27, 6);
  const owner = { kind, id: "example-owner" };
  const rings: string[] = [];
  const keeper = new Keeper({
    file: null,
    now: () => now,
    words: async (words) => words,
    afford: () => true,
    ring: async (w) => !!rings.push(w.news!.spoken),
  });
  const add = () =>
    keeper.add({
      owner,
      kind: "reminder",
      about: "submit the PM-KISAN form",
      language,
      deadline: deadline ? now + deadline : undefined,
    })!;
  async function tick(ms = 0) {
    now += ms;
    await keeper.tick();
    await keeper.settled();
  }
  function speak(w: Watch, answer: string) {
    assert.equal(w.state, "ringing");
    if (kind === "browser") assert.ok(keeper.pickUp(w.id, owner));
    const events: CallEvent[] = [];
    const call = new Call(languageById(language), (e) => events.push(e), {}, undefined, {
      silent: true,
      keeper,
      owner,
      deliveryId: w.id,
      requireCallbackConsent: true,
    });
    call.openedWith(w.news!);
    try {
      call.heard(answer, false);
      assert.ok(
        events.some((e) => e.type === "operator"),
        "fast path, no third party request",
      );
    } finally {
      call.end("end test");
    }
  }
  return { keeper, owner, rings, add, tick, speak };
}

for (const [language, question, later, done] of examples)
  for (const channel of ["phone", "browser"] as const) {
    test(language + " " + channel + " asks, follows up on request and stops after explicit completion", async () => {
      const { keeper, owner, rings, add, tick, speak } = setup(channel, language);
      const w = add();
      await tick();
      assert.ok(rings[0]?.includes(question));
      speak(w, later);
      assert.equal(w.state, "waiting");
      assert.equal(w.checkBacks, 1);
      assert.equal(keeper.snooze(w.id, owner, 15), false);
      await tick(wait - 1);
      assert.equal(rings.length, 1);
      await tick(1);
      speak(w, done);
      assert.equal(keeper.history(owner)[0]?.state, "completed");
      await tick(6 * wait);
      assert.equal(rings.length, 2);
    });
  }

test("two extra requests maximum, no silent extension on either channel", async () => {
  for (const kind of ["phone", "browser"] as const) {
    const { keeper, owner, rings, add, tick, speak } = setup(kind, "en");
    const w = add();
    await tick();
    for (let i = 0; i < 2; i++) {
      speak(w, "not yet");
      await tick(wait);
    }
    assert.match(rings[2]!, /no more calls/);
    speak(w, "Not yet.");
    assert.equal(keeper.snooze(w.id, owner, 15), false);
    assert.equal(keeper.history(owner)[0]?.state, "delivered");
    await tick(3 * wait);
    assert.equal(rings.length, 3);
  }
});

test("a missed follow-up never redials, a refusal or deadline blocks rescheduling", async () => {
  for (const kind of ["browser", "phone"] as const) {
    for (const scenario of ["no", "deadline", "missed", "cancel"]) {
      const { keeper, owner, rings, add, tick, speak } = setup(kind, "en", scenario === "deadline" ? wait : undefined);
      const w = add();
      await tick();
      speak(w, scenario === "no" ? "No thanks" : "not yet");
      if (scenario === "cancel") assert.ok(keeper.cancel(w.id, owner));
      await tick(wait);
      await tick(2 * wait);
      await tick(2 * wait);
      assert.equal(rings.length, scenario === "missed" ? 2 : 1);
    }
  }
  for (const msg of ["I'm not sure", "done?", "I am not done, no more calls", "Not yet, do not call again", ""])
    assert.equal(reminderReply(msg), null);
});

test("free Telugu example is restricted to the answering browser and returns the saved time", async () => {
  const { keeper, owner, tick } = setup("browser", "te");
  const begin = Date.UTC(2026, 11, 27, 6);
  assert.ok(taskAction(keeper, owner, { type: "demo_reminder", sample: "train" }, new Map(), begin).ok);
  const id = keeper.of(owner)[0]!.id;
  const answer = { type: "answer_demo", id };
  assert.equal(taskAction(keeper, owner, answer, new Map()).ok, false);
  await tick(60000);
  assert.equal(taskAction(keeper, { ...owner, id: "different" }, answer, new Map()).ok, false);
  const response = taskAction(keeper, owner, answer, new Map());
  assert.ok(response.ok && "sample" in response && response.sample === "train");
  assert.match(response.message, /5:20 PM/);
  assert.equal(taskAction(keeper, owner, answer, new Map()).ok, false);
});

test("a reply to a new question cannot postpone an old delivery", async (t) => {
  for (const kind of ["phone", "browser"] as const) {
    const { keeper, owner, add, tick } = setup(kind, "en");
    const w = add();
    await tick();
    if (kind === "browser") keeper.pickUp(w.id, owner);
    const replies: string[] = [];
    const call = new Call(
      languageById("en"),
      (event) => {
        if (event.type === "operator") replies.push(event.text);
      },
      {},
      undefined,
      { silent: true, keeper, owner, deliveryId: w.id, requireCallbackConsent: true },
    );
    t.after(() => call.end("done"));
    call.openedWith(w.news!);
    call.heard("Remind me tomorrow to submit my PM Kisan form", false);
    await new Promise<void>((r) => setImmediate(r));
    assert.match(replies[0]!, /what time/i);
    call.heard("not yet", false);
    await new Promise<void>((r) => setImmediate(r));
    assert.equal(w.checkBacks, undefined);
    assert.equal(keeper.history(owner).length, 1);
    assert.ok(!replies.some((s) => s.includes("fifteen minutes")));
  }
});
