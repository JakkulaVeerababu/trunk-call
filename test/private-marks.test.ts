import assert from "node:assert/strict";
import { test } from "node:test";
import { runTask, type TaskEvent } from "../src/operator/navigator.ts";
import { hooks, judge, type Move, practiceBrowser, script, serve, task } from "./practice.ts";

test("whatever the caller's own details touch is marked private before it can be seen", async () => {
  const run = async (move: Move, more: object = {}) => {
    const events: TaskEvent[] = [];
    await runTask({ ...task, ...more }, hooks(events), { judge, open: practiceBrowser, think: script([move]) });
    const at = events.findIndex((event) => event.type === "private");
    return { events, before: at < 0 ? events : events.slice(0, at), hidden: at >= 0 };
  };
  const type = (label: string, text: string): Move => ({
    name: "type",
    args: (ref) => ({ ref: ref(label), text, submit: false, why: "for Lakshmi" }),
  });
  // Side by side, because each of them waits for its page.
  const [plain, place] = await Promise.all([
    run(type("Crop", "Tomato")),
    run(type("Crop", "Tomato"), { asides: () => ["it is in Annamayya district, tomato"] }),
  ]);
  assert.ok(!plain.hidden, "a word of the question is public");
  assert.ok(
    plain.events.some(
      (event) => event.type === "step" && event.shown === 'Type "Tomato" in "Crop"' && event.text.includes("Lakshmi"),
    ),
    "watchers get the step without the operator's reason",
  );
  assert.ok(!place.hidden, "where a place is belongs to the question, and a web call keeps its replay");
  await Promise.all(
    [type("Crop", "98765, 43210"), type("OTP", "4321")].map(async (move) => {
      const { hidden, before } = await run(move);
      assert.ok(hidden);
      assert.doesNotMatch(JSON.stringify(before), /98765|4321/);
    }),
  );
  serve("../public/practice.html");
  try {
    const { hidden, before } = await run(type("Your name", "Lakshmi"));
    assert.ok(hidden);
    assert.doesNotMatch(JSON.stringify(before), /Lakshmi/);
  } finally {
    serve("./fixtures/mandi.html");
  }
});
