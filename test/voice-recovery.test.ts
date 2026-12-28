import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import https from "node:https";
import { afterEach, beforeEach, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { Call, type CallEvent } from "../src/call.ts";
import { LANGUAGES, languageById } from "../src/config.ts";
import { speak } from "../src/sarvam/speech.ts";

const realFetch = globalThis.fetch;
const previousKey = process.env.SARVAM_API_KEY;
const requests: string[] = [];
const fail = (status: number) => new Response("private_provider_detail", { status });
const success = () => Response.json({ audios: ["SUQz"] });
let answer: (path: string) => Response;

beforeEach(() => {
  process.env.SARVAM_API_KEY = "offline-only";
  globalThis.fetch = async (url) => {
    const path = new URL(String(url)).pathname;
    requests.push(path);
    return answer(path);
  };
});

afterEach(() => {
  requests.length = 0;
  globalThis.fetch = realFetch;
  if (previousKey === undefined) delete process.env.SARVAM_API_KEY;
  else process.env.SARVAM_API_KEY = previousKey;
});

async function until(ready: () => boolean) {
  for (let i = 0; i < 300; i++) {
    if (ready()) return;
    await delay(10);
  }
  assert.fail("Timed out waiting for the simulated call");
}

test("recognition retries only transient failures once and ignores audio in flight after rejection", async (t) => {
  // Replace the WebSocket TLS handshake itself. No network, provider or audio device.
  const requests: EventEmitter[] = [];
  t.mock.method(https, "request", () => {
    const handshake = Object.assign(new EventEmitter(), { end() {}, abort() {}, setHeader() {} });
    requests.push(handshake);
    return handshake;
  });
  const pcm = Buffer.alloc(3200);
  for (const statusCode of [401, 402, 403, 429, 503]) {
    const events: CallEvent[] = [];
    const call = new Call(languageById("te"), (event) => events.push(event));
    try {
      const reject = async () => {
        const before = requests.length;
        call.hear(pcm);
        assert.equal(requests.length, before + 1);
        requests.at(-1)!.emit("response", { headers: {}, statusCode, resume() {} });
        await delay(0);
        call.hear(pcm);
        assert.equal(requests.length, before + 1, "late frames must not recreate a paid socket");
      };
      await reject();
      const failures = () => events.filter((e) => e.type === "problem" && e.code === "mic");
      assert.equal(failures().length, 1);
      assert.equal("retryable" in failures()[0]!, statusCode === 503);
      if (statusCode === 503) {
        call.resumeMic();
        await reject();
        assert.equal(failures().length, 2);
        assert.ok(!("retryable" in failures()[1]!));
      }
    } finally {
      call.end("Test complete", false);
    }
  }
});

test("speech retries a temporary failure once, but stops on rejection or interruption", async () => {
  const en = languageById("en");
  answer = () => (requests.length === 1 ? fail(502) : success());
  assert.equal(await speak("A short reply.", en), "SUQz");
  assert.deepEqual(requests, ["/text-to-speech", "/text-to-speech"]);
  answer = () => fail(400);
  await assert.rejects(speak("Rejected.", en));
  assert.equal(requests.length, 3);
  answer = () => fail(503);
  const interrupt = new AbortController();
  const pending = speak("Please stop.", en, interrupt.signal);
  await delay(10);
  interrupt.abort();
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(requests.length, 4);
});

test("a silent answer keeps its text, does not leak upstream detail and the next turn has audio", async () => {
  const events: CallEvent[] = [];
  const call = new Call(languageById("en"), (e) => events.push(e), {}, undefined, {
    opening: { spoken: "Here is your requested answer.", background: "A saved result." },
  });
  try {
    answer = () => fail(503);
    call.start();
    await until(() => events.some((e) => e.type === "problem"));
    assert.ok(events.some((e) => e.type === "operator" && e.text === "Here is your requested answer."));
    assert.ok(!events.some((e) => e.type === "audio"));
    assert.equal(requests.length, 2);
    answer = (path) =>
      path === "/text-to-speech"
        ? success()
        : Response.json({ choices: [{ message: { content: "I can hear you." } }] });
    call.heard("Can you hear me now?", false);
    await until(() => events.some((e) => e.type === "audio"));
    assert.ok(events.some((e) => e.type === "operator" && e.text === "I can hear you."));
    assert.equal(events.filter((e) => e.type === "problem").length, 1);
    assert.doesNotMatch(JSON.stringify(events), /private_provider_detail|text-to-speech/);
  } finally {
    call.end("Test complete", false);
  }
});

test("a failed planner gives the phone a local reply in each language with no second provider request", async () => {
  answer = () => fail(400);
  const replies = new Set<string>();
  for (const language of LANGUAGES) {
    const events: CallEvent[] = [];
    const call = new Call(language, (e) => events.push(e), {}, undefined, { silent: true });
    try {
      call.heard("Tell me about coconut trees", false);
      await until(() => events.some((e) => e.type === "operator"));
      const words = events.find((e) => e.type === "operator")!.text;
      assert.ok(words.length > 10);
      assert.ok(events.some((e) => e.type === "problem" && e.code === "turn"));
      assert.doesNotMatch(JSON.stringify(events), /private_provider_detail|chat\/completions|returned 400/);
      replies.add(words);
    } finally {
      call.end("Test complete", false);
    }
  }
  assert.equal(replies.size, LANGUAGES.length);
  assert.deepEqual(
    requests,
    LANGUAGES.map(() => "/v2/chat/completions"),
  );
});
