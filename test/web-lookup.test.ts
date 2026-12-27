import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as turn } from "node:timers/promises";
import { answerTask } from "../src/operator/answer.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import type { Judge } from "../src/operator/gate.ts";
import { runTask, type TaskHooks } from "../src/operator/navigator.ts";
import { Routes } from "../src/operator/routes.ts";
import { searchWeb } from "../src/sarvam/scout.ts";

const query = { goal: "Who leads the competition?", siteId: "web", readOnlyWeb: true };
const lead = { url: "https://example.org/results", title: "Results", shows: "An unverified hint" };
const hooks = (signal = new AbortController().signal): TaskHooks => ({
  emit: () => {},
  ask: async () => assert.fail("unexpected clarification"),
  confirm: async () => assert.fail("unexpected consent"),
  signal,
});
const failOpen = async () => assert.fail("an empty search must not start the browser");
const judge = (async () => ({ unfit: 0, supported: 1, planted: 0 })) as Judge;
const action = (name: string, args: Record<string, unknown> = {}) => ({
  text: "",
  calls: [{ name, args, id: "1" }],
  raw: { role: "assistant" as const, content: null },
});
function browser() {
  let url = "about:blank";
  const text = "The public standings list Mira in first place.";
  return {
    goto: async (address: string) => {
      if (address.endsWith("/missing")) throw new Error("unreachable");
      url = address;
    },
    fullText: async () => text,
    visibleDocument: async () => ({ url, text }),
    screenshot: async () => "",
    pictureOf: async () => "",
    close: async () => {},
    observe: async () => ({ url, text, title: "Results", screenshot: "", elements: [] }),
  } as unknown as OperatorBrowser;
}

test("an empty or failed public search ends before browser vision, with no retry", async () => {
  for (const broken of [false, true]) {
    let attempts = 0;
    const result = await answerTask(query, hooks(), {
      routes: new Routes(null),
      navigator: { open: failOpen },
      findPages: async () => {
        attempts++;
        if (broken) throw new Error("offline");
        return [];
      },
    });
    assert.equal(result.status, "failed");
    assert.equal(attempts, 1);
  }
});

test("the preparation deadline reaches the active search and no second lookup starts", async () => {
  let attempts = 0;
  let stopped = false;
  const result = await answerTask({ ...query, timeoutMs: 60 }, hooks(), {
    routes: new Routes(null),
    navigator: { open: failOpen },
    findPages: (_goal, _search, signal) =>
      new Promise((resolve) => {
        attempts++;
        const timer = setTimeout(() => resolve([]), 1500);
        signal?.addEventListener(
          "abort",
          () => {
            stopped = true;
            clearTimeout(timer);
            resolve([]);
          },
          { once: true },
        );
      }),
  });
  assert.equal(result.status, "failed");
  assert.equal(attempts, 1);
  assert.equal(stopped, true);
});

test("unreachable results skip to the next source and the page must prove the answer", async () => {
  let attempts = 0,
    vision = 0;
  const result = await answerTask(query, hooks(), {
    routes: new Routes(null),
    findPages: async () => {
      attempts++;
      return [{ ...lead, url: "https://example.org/missing" }, lead];
    },
    navigator: {
      open: async () => browser(),
      judge,
      think: async (request) => {
        vision++;
        assert.ok(!request.tools?.some((t) => t.function.name === "search_web"));
        return action("finish", {
          answer: "Mira is in first place.",
          quotes: ["The public standings list Mira in first place."],
        });
      },
    },
  });
  assert.equal(attempts, 1);
  assert.equal(vision, 1);
  assert.equal(result.status, "done");
  if (result.status === "done") assert.equal(result.url, lead.url);
});

test("a hallucinated second search cannot trigger a second managed-agent charge", async () => {
  let attempts = 0;
  const result = await answerTask(query, hooks(), {
    routes: new Routes(null),
    findPages: async () => {
      attempts++;
      return [lead];
    },
    navigator: { open: async () => browser(), judge, think: async () => action("search_web", { query: "leader" }) },
  });
  assert.equal(attempts, 1);
  assert.equal(result.status, "failed");
});

test("a stale previously learned URL permits a single replacement search", async () => {
  let attempts = 0;
  const result = await runTask({ ...query, start: "https://example.org/missing" }, hooks(), {
    open: async () => browser(),
    judge,
    search: async () => {
      attempts++;
      return [lead];
    },
    think: async () => action("search_web"),
  });
  assert.equal(attempts, 1);
  assert.equal(result.status, "failed");
});

test("a remembered page that lost the answer still gets one real search", async () => {
  let attempts = 0;
  const result = await runTask({ ...query, start: "https://example.org/old" }, hooks(), {
    open: async () => browser(),
    judge,
    search: async () => {
      attempts++;
      return [lead];
    },
    think: async () =>
      attempts
        ? action("finish", {
            answer: "Mira is in first place.",
            quotes: ["The public standings list Mira in first place."],
          })
        : action("give_up", { reason: "Not on this page" }),
  });
  assert.equal(attempts, 1);
  assert.equal(result.status, "done");
});

test("a general form still has the normal operator tools after an empty search", async () => {
  let opened = false;
  await answerTask({ ...query, readOnlyWeb: false }, hooks(), {
    routes: new Routes(null),
    findPages: async () => [],
    navigator: {
      open: async () => browser(),
      judge,
      think: async (request) => {
        opened = true;
        assert.ok(request.tools?.some((t) => t.function.name === "search_web"));
        return action("give_up", { reason: "No form" });
      },
    },
  });
  assert.ok(opened);
});

test("identical simultaneous searches share work until the last listener cancels", async () => {
  const a = new AbortController(),
    b = new AbortController();
  const signals: AbortSignal[] = [];
  const search = async (_question: string, signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<never>((_, reject) =>
      signal.addEventListener("abort", () => reject(signal.reason), { once: true }),
    );
  };
  const first = searchWeb("Today's  standings", search, a.signal);
  const second = searchWeb("today's standings", search, b.signal);
  await turn();
  assert.equal(signals.length, 1);
  a.abort();
  await assert.rejects(first, { name: "AbortError" });
  assert.equal(signals[0]!.aborted, false);
  b.abort();
  await assert.rejects(second, { name: "AbortError" });
  assert.equal(signals[0]!.aborted, true);
  assert.deepEqual(await searchWeb("today's standings", async () => [lead]), [lead]);
});
test("a website that was fine and then refuses robots is left alone at once", async () => {
  let url = "about:blank";
  const wall = "Access denied. Please verify you are human. CAPTCHA required.";
  const shown = () => (url.endsWith("/2") ? wall : "Today the city library opens at nine. ".repeat(20));
  const site = {
    ...browser(),
    goto: async (address: string) => {
      url = address;
    },
    blank: async () => {
      url = "about:blank";
    },
    back: async () => {},
    fullText: async () => shown(),
    visibleDocument: async () => ({ url, text: shown() }),
    observe: async () => ({ url, text: shown(), title: "Library", screenshot: "", elements: [] }),
  } as unknown as OperatorBrowser;
  let turns = 0;
  const steps: string[] = [];
  await runTask(
    { goal: "When does the library open?", siteId: "web", leads: [{ ...lead, url: "https://lib.example.com/1" }] },
    {
      ...hooks(),
      emit: (event) => {
        if (event.type === "step") steps.push(event.text);
      },
    },
    {
      open: async () => site,
      judge,
      search: async () => [],
      think: async (request) => {
        assert.doesNotMatch(JSON.stringify(request.messages), /verify you are human/, "the wall is never worked on");
        return turns++
          ? action("give_up", { reason: "Not there" })
          : action("open_url", { url: "https://lib.example.com/2", why: "opening hours" });
      },
    },
  );
  assert.match(steps.join("\n"), /lib\.example\.com refuses automated visitors/);
});
