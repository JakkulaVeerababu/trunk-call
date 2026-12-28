import assert from "node:assert/strict";
import { test } from "node:test";
import type { CallEvent } from "../src/call.ts";
import { Exchange } from "../src/exchange.ts";
import { stoppedWords } from "../src/operator/voice-replies.ts";
import { PhoneDesk } from "../src/phone.ts";
import { PACE, sameRetry } from "../src/turn-taking.ts";

/** The voice gateway can drop a tool reply, resend its question, or interrupt
 * a poll. Replay those orderings with no handset, provider or credentials. */
function replay(plannerPending = false) {
  const heard: string[] = [];
  let send: (event: CallEvent) => void = () => assert.fail("No open line");
  let asking = false;
  const desk = new PhoneDesk(new Exchange(null, async () => assert.fail("A replay must never dial")), 1, ((
    _lang: unknown,
    emit: typeof send,
  ) => {
    send = emit;
    return {
      heard: (words: string) => heard.push(words),
      waitingForCaller: () => asking,
      watchCommand: () => null,
      working: () => plannerPending && heard.length > 1,
      speakIn() {},
      moreAsked: () => false,
      delivered() {},
      end: () => emit({ type: "ended", reason: "done" }),
    };
  }) as never);
  const body = { interaction_id: "synthetic", language: "Telugu" };
  return {
    heard,
    turn: (words: string) => desk.turn({ ...body, words }),
    wait: () => desk.wait(body),
    lost: (reply: Awaited<ReturnType<typeof desk.wait>>) => desk.lost(body, reply),
    asking: (active: boolean) => {
      asking = active;
    },
    speak: (text: string, turn: number, result = false) =>
      send({ type: "operator", text, turn, ...(result ? { result: true } : {}) }),
    task: (state: "started" | "done" | "failed") => send({ type: "task", goal: "test", state }),
  };
}

test("retries are bounded by the original acknowledgement and preserve digits, units and corrections", () => {
  const before = { words: "Train 12727 at 12:45?", at: 1000, replied: true };
  assert.ok(sameRetry(before, "train 12727  at 12:45.", 1277));
  for (const changed of ["Train 12728 at 12:45?", "Train 12727 at 12.45?", "Train 12727 at 12:45 PM?"])
    assert.ok(!sameRetry(before, changed, 1277));
  assert.ok(!sameRetry(before, before.words, 1000 + PACE.merge));
  assert.ok(!sameRetry({ ...before, replied: false }, before.words, 1277));
});

test("one Telugu question reaching the line before and after a progress reply starts one lookup", async () => {
  const line = replay();
  const words = "AWS హ్యాకథాన్ గురించి చెప్పండి";
  const original = line.turn(words);
  const resend = line.turn(words);
  line.task("started");
  line.speak("చూస్తున్నాను.", 1);
  const progress = await original;
  assert.deepEqual(await resend, progress);
  line.lost(progress);
  assert.deepEqual(await line.turn(words + "."), { say: "", status: "working" });
  line.task("done");
  line.speak("AWS సమాచారం.", 1, true);
  const result = { say: "AWS సమాచారం.", status: "listening" };
  assert.deepEqual(await line.turn(words), result);
  assert.deepEqual(await line.turn(words), result);
  assert.deepEqual(line.heard, [words]);
});

test("a failed answer may be retried immediately", async () => {
  const line = replay();
  const words = "రైలు సమయం ఎంత?";
  const first = line.turn(words);
  line.task("started");
  line.task("failed");
  line.speak("దొరకలేదు.", 1, true);
  await first;
  const retry = line.turn(words);
  assert.deepEqual(line.heard, [words, words]);
  line.speak("చూస్తున్నాను.", 2);
  await retry;
});

test("a stop releases a pending decision immediately and discards queued, lost and late responses", async () => {
  const line = replay(true);
  const request = line.turn("రైలు సమయం ఎంత?");
  line.task("started");
  line.speak("చూస్తున్నాను.", 1);
  line.lost(await request);
  line.asking(true);
  const held = line.turn("సరే");
  line.speak("Old question", 1);
  const stop = line.turn("ఇంకా ఆపేయండి.");
  assert.deepEqual(line.heard, ["రైలు సమయం ఎంత?", "ఇంకా ఆపేయండి."], "stop bypassed both hold timers");
  line.asking(false);
  line.task("failed");
  line.speak("Stale result", 1, true);
  line.speak("ఆపాను.", 3);
  assert.deepEqual(await held, { say: "", status: "working" });
  assert.deepEqual(await stop, { say: "ఆపాను.", status: "listening" });
  assert.equal((await line.wait()).say, "ఆపాను.");
  const fresh = line.turn("వాతావరణం ఎలా ఉంది?");
  assert.equal(line.heard.at(-1), "వాతావరణం ఎలా ఉంది?", "the canceled planner cannot hold new speech");
  line.speak("చూస్తున్నాను.", 4);
  assert.equal((await fresh).say, "చూస్తున్నాను.");
});

test("stop followed by a fresh question interrupts a poll and keeps the entire new utterance", async () => {
  const line = replay();
  const request = line.turn("బంగారం ధర ఎంత?");
  line.task("started");
  line.speak("చూస్తున్నాను.", 1);
  await request;
  const poll = line.wait();
  line.speak("Price", 1, true);
  const next = "ఆపేయ్, ఆపేయ్, హైదరాబాద్‌లో వర్షం వస్తుందా?";
  const fresh = line.turn(next);
  const retry = line.turn(next);
  assert.deepEqual(line.heard, ["బంగారం ధర ఎంత?", next]);
  line.task("failed");
  line.task("started");
  line.speak("Late price", 1, true);
  line.speak("Looking for rain.", 2);
  assert.deepEqual(await poll, { say: "", status: "working" });
  assert.deepEqual(await fresh, { say: "Looking for rain.", status: "working" });
  assert.deepEqual(await retry, await fresh);
  line.task("done");
  line.speak("Rain expected.", 2, true);
  assert.deepEqual(await line.wait(), { say: "Rain expected.", status: "listening" });
});

test("all eleven languages can stop the real operator without a model call or a callback", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", () => assert.fail("Local commands must not use a provider"));
  const desk = new PhoneDesk(new Exchange(null, async () => assert.fail("A stop cannot call back")), 1);
  const commands = {
    en: "Stop talking!",
    te: "ఇంకా ఆపేయ్, ఆపేయ్.",
    hi: "रुकिए।",
    ta: "நிறுத்துங்கள்",
    kn: "ನಿಲ್ಲಿಸಿ",
    ml: "നിർത്തൂ",
    mr: "थांबा",
    gu: "રોકો",
    bn: "থামুন",
    pa: "ਰੁਕੋ",
    od: "ଅଟକାନ୍ତୁ",
  };
  for (const [language, words] of Object.entries(commands)) {
    const body = { interaction_id: language, language, words };
    assert.deepEqual(await desk.turn(body), { say: stoppedWords(language), status: "listening" }, language);
    await desk.ended({ interaction_id: language });
  }
  assert.equal(fetch.mock.callCount(), 0);
});
