import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { Call, type CallEvent } from "../src/call.ts";
import { LANGUAGES, languageById } from "../src/config.ts";
import { Exchange } from "../src/exchange.ts";
import { boardAsk, boardRequested } from "../src/operator/leaderboard.ts";
import type { Task } from "../src/operator/navigator.ts";
import { confirmEvent, eventMismatch, eventProofProblem, eventSearch } from "../src/operator/spoken-events.ts";
import { failedWords, stoppedWords } from "../src/operator/voice-replies.ts";
import { PhoneDesk } from "../src/phone.ts";

const noisy = "వీ మేక్ డౌట్ ఏడబ్ల్యూఎస్ హ్యాక్సోన్ గురించి చెప్పు, లేటెస్ట్ హ్యాక్సోన్ గురించి.";
const correction = "ఇంకా ఆపేయ్, ఇంకా ఆపేయ్, ఆపేయ్, ఆపేయ్. " + noisy;
const clear = "Tell me about the latest WeMakeDevs AWS hackathon";
const sarvam = "Who is first in the Sarvam hackathon?";
test("event names stay anchored to the caller even if the planner swaps hosts", () => {
  for (const question of [
    noisy,
    clear,
    "Who leads the AWS hackathon?",
    "Google hackathon top 3",
    "Which hackathon did you enter?",
    "My rank please",
  ]) {
    assert.equal(boardRequested(question), false, question);
    assert.equal(boardAsk(question), null, question);
    assert.equal(eventMismatch(question, sarvam), true, question);
  }
  for (const q of [
    "What are the top prizes in Sarvam hackathon?",
    "Who was in first place in Sarvam hackathon 2025?",
    "Who are the leading sponsors of the Sarvam hackathon?",
  ])
    assert.equal(boardRequested(q), false, q);
  assert.equal(eventMismatch("When is the Sarvam hackathon?", clear), true);
  assert.equal(eventMismatch(clear, "What AWS credits can I buy?"), true);
  assert.equal(boardRequested(sarvam), true);
  assert.equal(boardRequested("What is the rank of the Comets in the Sarvam hackathon?"), true);
  assert.equal(boardRequested("Tell me about the latest Sarvam hackathon"), false);
  assert.equal(boardRequested("AWS vs Sarvam hackathon top 3"), false);
  assert.equal(eventMismatch(clear, "Tell me about the latest AWS hackathon"), true);
  assert.equal(eventMismatch(clear, clear), false);
  assert.equal(eventMismatch("What time is my train?", "Departure time at Guntur"), false);
});

test("precise event questions bypass planning. Ambiguous audio needs explicit confirmation", () => {
  for (const q of [
    clear,
    "లేటెస్ట్ ఏడబ్ల్యూఎస్ హ్యాకథాన్ గురించి చెప్పు",
    "नवीनतम एडब्ल्यूएस हैकाथॉन के बारे में बताइए",
    "A W S hackathon details",
  ]) {
    const task = eventSearch(q, "te");
    assert.ok(task && "goal" in task, q);
    assert.equal(task.siteId, "web");
    assert.ok(task.readOnlyWeb);
    assert.match(task.goal, /AWS hackathon/);
    assert.doesNotMatch(task.goal, /sarvam/i);
  }
  for (const q of [
    "Remind me about the AWS hackathon",
    "AWS hackathon in Pune",
    "AWS hackathon 2025",
    "Call me when the AWS hackathon starts",
    "AWS hackathon deadline and prizes",
    "Who is first in the Sarvam hackathon?",
  ])
    assert.equal(eventSearch(q, "en"), null, q);
  const pending = eventSearch(noisy, "te");
  assert.ok(pending && "prompt" in pending);
  assert.match(pending.prompt, /WeMakeDevs AWS/);
  assert.match(confirmEvent(pending, "అవునండి.")!.goal, /WeMakeDevs AWS/);
  for (const other of ["yes call me", "no", "అవును కాదు", "రేపు వర్షం వస్తుందా?"])
    assert.equal(confirmEvent(pending, other), null);
  assert.equal(confirmEvent({ ...pending, at: Date.now() - 61_000 }, "yes"), null);
});

test("even a supported ranking cannot be evidence for a different event", () => {
  const wrong = ["Sarvam hackathon, first place Team A."];
  assert.ok(eventProofProblem(clear, wrong[0]!, wrong, "https://www.sarvam.ai/year-end-hackathon"));
  assert.ok(eventProofProblem(clear, "The AWS event starts Friday", ["Starts Friday"], "https://example.org/news"));
  assert.equal(
    eventProofProblem(clear, "Starts Friday", ["WeMakeDevs AWS hackathon starts Friday"], "https://example.org/agenda"),
    null,
  );
});

test("interrupted Telugu question, clarification and confirmation produce only one read-only query", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected network");
  });
  const exchange = new Exchange(null, async () => assert.fail("no calls"));
  const tasks: Task[] = [];
  const desk = new PhoneDesk(
    exchange,
    1,
    (lang, emit) => {
      const call = new Call(lang, emit, {}, undefined, { silent: true });
      return Object.assign(call, {
        lookUp: async (task: Task) => {
          tasks.push(task);
          emit({ type: "operator", text: "చూస్తున్నాను." });
        },
      });
    },
    0,
  );
  const id = "offline-change-topic";
  const ask = (words: string) => desk.turn({ interaction_id: id, language: "Telugu", words });
  t.after(async () => {
    await desk.ended({ interaction_id: id });
  });
  const reply = await ask(correction);
  assert.match(reply.say, /WeMakeDevs AWS/);
  assert.equal(reply.status, "listening");
  assert.equal(tasks.length, 0);
  await ask("అవును");
  assert.equal(tasks.length, 1);
  assert.match(tasks[0]!.goal, /WeMakeDevs AWS/);
  assert.equal(tasks[0]!.siteId, "web");
  assert.equal(network.mock.callCount(), 0);
});

test("a failed event search cannot generate names, numbers or leaderboard answers", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () => {
    throw Error("unexpected network");
  });
  const events: CallEvent[] = [];
  const call = new Call(languageById("te"), (e) => events.push(e), {}, undefined, {
    silent: true,
    answer: { findPages: async () => [] },
  });
  t.after(() => call.end("test", false));
  call.heard("లేటెస్ట్ AWS హ్యాకథాన్ గురించి చెప్పు", false);
  await t.waitFor(() => assert.ok(events.some((e) => e.type === "operator" && e.result)), { timeout: 5000 });
  const reply = events.find((e) => e.type === "operator" && e.result);
  assert.ok(reply?.type === "operator");
  assert.match(reply.text, /హ్యాకథాన్/);
  assert.doesNotMatch(reply.text, /సర్వం|వ్యక్తి|స్థాన|[0-9]/u);
  assert.ok(events.some((e) => e.type === "task" && e.state === "failed"));
  assert.ok(!events.some((e) => e.type === "proof"));
  assert.equal(network.mock.callCount(), 0);
});
test("even an unoffered leaderboard tool or a rewritten site cannot override the spoken host", async (t) => {
  const oldKey = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "offline-only";
  t.after(() => {
    if (oldKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = oldKey;
  });
  let tool = "hackathon_board";
  let plans = 0;
  let suppliedBoard = false;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (url.endsWith("/v2/systemone"))
      return Response.json({
        answers: Object.fromEntries(Object.keys(body.questions).map((k) => [k, { noul: 0.01 }])),
      });
    if (!url.endsWith("/v2/chat/completions")) throw Error("Unexpected network");
    plans++;
    suppliedBoard ||= body.tools.some((x: { function: { name: string } }) => x.function.name === "hackathon_board");
    const args = { site_id: "hackathon", say: "Reading a leaderboard!", goal: sarvam, ask: "top", number: 3 };
    return Response.json({
      choices: [
        {
          message: {
            content: null,
            tool_calls: [{ id: "a", type: "function", function: { name: tool, arguments: JSON.stringify(args) } }],
          },
        },
      ],
    });
  });
  for (tool of ["hackathon_board", "look_up"]) {
    const events: CallEvent[] = [];
    const call = new Call(
      languageById("en"),
      (e) => events.push(e),
      { open: async () => assert.fail("No board") },
      undefined,
      { silent: true },
    );
    try {
      call.heard("When does registration close for the AWS hackathon?", false);
      await (call as unknown as { turns: Promise<void> }).turns;
      assert.equal(
        events.some((e) => e.type === "task" || e.type === "proof"),
        false,
      );
      const lines = events.flatMap((e) => (e.type === "operator" ? [e.text] : []));
      assert.equal(lines.length, 1);
      assert.match(lines[0]!, /hackathon/i);
      assert.doesNotMatch(lines[0]!, /sarvam|leaderboard|rank|first place/i);
    } finally {
      call.end("test", false);
    }
  }
  assert.equal(plans, 2);
  assert.equal(suppliedBoard, false);
});

test("an event follow-up cannot authorize a call or be carried across unrelated turns", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () => {
    throw Error("Unexpected network");
  });
  const lines: string[] = [];
  const call = new Call(
    languageById("te"),
    (e) => {
      if (e.type === "operator") lines.push(e.text);
    },
    {},
    undefined,
    { silent: true },
  );
  t.after(() => call.end("test", false));
  call.heard(noisy, false);
  await tick();
  assert.ok(call.clarifiesSubject("అవును"));
  assert.ok(!call.clarifiesSubject("అవును నాకు కాల్ చెయ్యి"));
  call.heard("ఇంకా ఆపేయండి", false);
  await tick();
  assert.equal(call.waitingForCaller(), false);
  assert.equal(call.clarifiesSubject("అవును"), false);
  assert.match(lines.at(-1)!, /ఆపాను/);
  assert.equal(network.mock.callCount(), 0);
});

test("short stop and failure messages are present for each supported voice", () => {
  for (const { id } of LANGUAGES) {
    const messages = [failedWords(id, clear), failedWords(id, "Where?"), stoppedWords(id)];
    assert.equal(new Set(messages).size, 3);
    for (const line of messages) {
      assert.ok(line.trim());
      if (id !== "en") assert.doesNotMatch(line, /[a-z]/i);
    }
  }
});
