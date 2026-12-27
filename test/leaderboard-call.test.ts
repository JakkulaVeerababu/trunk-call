import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { Exchange } from "../src/exchange.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import { contestPage } from "../src/operator/leaderboard.ts";
import { PhoneDesk } from "../src/phone.ts";

const question = "sarvam year end hackathon top place lo evaru unnaru";
const telugu = "సర్వం ఇయర్ ఎండ్ హ్యాకథాన్ లో టాప్ ప్లేస్ లో ఎవరు ఉన్నారు?";

function sample() {
  const date = new Date(Date.now() + 330 * 60_000);
  const month = date.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const h = date.getUTCHours(),
    minutes = String(date.getUTCMinutes()).padStart(2, "0");
  const stamp =
    "Updated " + date.getUTCDate() + " " + month + ", " + (h % 12 || 12) + ":" + minutes + (h < 12 ? " am" : " pm");
  return {
    url: contestPage,
    text: [
      "Live leaderboard",
      "1st place",
      "Sita",
      "Team: Comets · @omitted",
      "Building",
      "Share",
      "120",
      "points",
      "2nd place",
      "Ram",
      "Share",
      "108",
      "points",
      "3rd place",
      "Arun",
      "Share",
      "98",
      "points",
      "How the score works",
      stamp,
    ].join("\n"),
  };
}

function setup(read = async () => sample()) {
  const events: CallEvent[] = [];
  const opened: string[] = [];
  let closed = 0;
  const page = {
    async openUntil(url: string) {
      opened.push(url);
      return "";
    },
    async clearView() {},
    async rowsFrom() {
      return [];
    },
    async pictureOf() {
      return "picture";
    },
    visibleDocument: read,
    async close() {
      closed++;
    },
  } as unknown as OperatorBrowser;
  const make = (emit: (event: CallEvent) => void = () => {}) =>
    new Call(
      languageById("te"),
      (e) => {
        events.push(e);
        emit(e);
      },
      { open: async () => page },
      undefined,
      { silent: true },
    );
  return { events, opened, make, closed: () => closed };
}

test("the phone returns the top places on the initial turn, without a wait request", async (t) => {
  const f = setup();
  const exchange = new Exchange(null, async () => {
    throw Error("unexpected outbound call");
  });
  const desk = new PhoneDesk(exchange, 1, (_language, emit) => f.make(emit));
  const body = { interaction_id: "fixture", language: "te", words: question };
  t.after(async () => {
    await desk.ended({ interaction_id: body.interaction_id });
  });
  const reply = await desk.turn(body);
  assert.equal(reply.status, "listening");
  for (const detail of [/Sita/, /Comets/, /120/, /Ram/, /108/, /Arun/, /98/]) assert.match(reply.say, detail);
  assert.doesNotMatch(reply.say, /omitted/);
  assert.deepEqual(f.opened, [contestPage]);
  assert.equal(f.closed(), 1);
  const proof = f.events.find((e) => e.type === "proof");
  assert.equal(proof?.quality, "verified");
  assert.equal(proof?.support, null);
  assert.equal(proof?.url, contestPage);
  assert.equal(proof?.official, true);
  assert.deepEqual(
    f.events.filter((e) => e.type === "task").map((e) => e.state),
    ["started", "done"],
  );
});

test("a Telugu voice transcript skips paid planning and never guesses when a podium is incomplete", async (t) => {
  const f = setup(async () => {
    throw new Error("the page broke");
  });
  const call = f.make();
  t.after(() => call.end("test"));
  call.heard(telugu, true);
  await tick();
  assert.deepEqual(f.opened, [contestPage]);
  assert.equal(call.meter.rupees, 0);
  assert.ok(!f.events.some((e) => e.type === "proof" || e.type === "problem"));
  assert.match(f.events.find((e) => e.type === "operator")?.text ?? "", /చదవలేకపోయాను/);
  assert.ok(f.events.some((e) => e.type === "task" && e.state === "failed"));
});

test("a hangup closes the reader and suppresses late answers", async () => {
  const deferred = Promise.withResolvers<ReturnType<typeof sample>>();
  const f = setup(() => deferred.promise);
  const call = f.make();
  call.heard(question, false);
  await tick();
  call.end("hang up");
  deferred.resolve(sample());
  await tick();
  assert.equal(f.closed(), 1);
  assert.ok(!f.events.some((e) => e.type === "proof" || e.type === "operator"));
  assert.equal(f.events.at(-1)?.type, "ended");
});
