import assert from "node:assert/strict";
import { type TestContext, test } from "node:test";
import { setImmediate as turn } from "node:timers/promises";
import { currentMeter, Meter } from "../src/meter.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import type { Judge } from "../src/operator/gate.ts";
import type { ChatRequest } from "../src/sarvam/chat.ts";

// Set the local worker's slot budget before loading the vision queue. All HTTP is mocked.
process.env.SARVAM_API_KEY = "test-key";
process.env.VISION_REQUESTS_PER_MINUTE = "2";
const { see } = await import("../src/sarvam/see.ts");
const { runTask } = await import("../src/operator/navigator.ts");
const request: ChatRequest = { model: "glm5.3-flash", messages: [] };
const reply = (content: string) => Response.json({ choices: [{ message: { content } }] });
let now = Date.now();
function simulate(t: TestContext, fetch: (signal: AbortSignal, model: string) => Promise<Response>) {
  now += 300_000;
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
  t.mock.method(globalThis, "fetch", (_url: string, init: RequestInit) =>
    fetch(init.signal!, JSON.parse(String(init.body)).model),
  );
}

test("the first vision answer wins while the fallback waits for a slot, with no later charge", async (t) => {
  const first = Promise.withResolvers<Response>();
  const calls: string[] = [];
  simulate(t, async (_signal, model) => {
    calls.push(model);
    return calls.length === 1 ? reply("warm") : first.promise;
  });
  await see(request);
  const answer = see(request);
  await turn();
  t.mock.timers.tick(9100);
  await turn();
  first.resolve(reply("ready"));
  await turn();
  assert.equal(await Promise.race([answer.then((r) => r.text), turn().then(() => "still waiting")]), "ready");
  const meter = new Meter();
  meter.limit(1, () => {});
  const blocked = currentMeter.run(meter, () => see(request));
  meter.add("test", 1);
  await assert.rejects(blocked, { name: "AbortError" });
  t.mock.timers.tick(65_000);
  await turn();
  assert.deepEqual(calls, [request.model, request.model]);
});

test("a winning fallback aborts the outstanding primary HTTP request", async (t) => {
  const calls: string[] = [];
  let stopped = false;
  simulate(t, async (signal, model) => {
    calls.push(model);
    if (model === "gemma4") return reply("backup");
    return new Promise<Response>((_, reject) =>
      signal.addEventListener(
        "abort",
        () => {
          stopped = true;
          reject(signal.reason);
        },
        { once: true },
      ),
    );
  });
  const pending = see(request);
  await turn();
  t.mock.timers.tick(9100);
  assert.equal((await pending).text, "backup");
  assert.deepEqual(calls, [request.model, "gemma4"]);
  assert.ok(stopped);
});

test("a busy primary permits one fallback and a permanent error permits none", async (t) => {
  let status = 429;
  const calls: string[] = [];
  simulate(t, async (_signal, model) => {
    calls.push(model);
    return model === "gemma4" ? reply("available") : new Response("", { status });
  });
  assert.equal((await see(request)).text, "available");
  assert.deepEqual(calls, [request.model, "gemma4"]);
  t.mock.timers.tick(65_000);
  status = 403;
  await assert.rejects(see(request), { status });
  assert.deepEqual(calls, [request.model, "gemma4", request.model]);
});

test("a cancelled call never starts a fallback or a late retry", async (t) => {
  let sent = 0;
  const controller = new AbortController();
  simulate(t, async (signal) => {
    sent++;
    return new Promise<Response>((_, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason), { once: true }),
    );
  });
  const pending = see({ ...request, signal: controller.signal });
  await turn();
  controller.abort(new Error("caller left"));
  await assert.rejects(pending, /caller left/);
  t.mock.timers.tick(65_000);
  await turn();
  assert.equal(sent, 1);
});

test("both grouped web pages and a single page pass the stop signal to the active model", async () => {
  const url = "https://example.org/result";
  const text = "This is a public page showing the local bus timetable.";
  const browser = {
    goto: async () => {},
    screenshot: async () => "",
    visibleDocument: async () => ({ url, text }),
    observe: async () => ({ url, text, title: "Bus times", elements: [], screenshot: "" }),
    close: async () => {},
  } as unknown as OperatorBrowser;
  for (const grouped of [false, true]) {
    const stop = new AbortController();
    let active: AbortSignal | undefined;
    const pending = runTask(
      {
        goal: "Bus times?",
        siteId: "web",
        ...(grouped
          ? { readOnlyWeb: true, leads: [{ url, title: "Bus times", shows: text }] }
          : { start: url, page: browser }),
      },
      { signal: stop.signal, ask: async () => "", emit: () => {}, confirm: async () => false },
      {
        open: async () => browser,
        judge: (async () => ({ unfit: 0 })) as Judge,
        think: async (request) => {
          active = request.signal;
          stop.abort();
          return new Promise(() => {});
        },
      },
    );
    await assert.rejects(pending, { name: "AbortError" });
    assert.equal(active?.aborted, true);
  }
});
