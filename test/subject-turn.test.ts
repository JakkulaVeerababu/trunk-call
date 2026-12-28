import assert from "node:assert/strict";
import { test } from "node:test";
import { Call } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import type { Task } from "../src/operator/navigator.ts";
import { isShopPrice } from "../src/operator/prices.ts";
import { quickTask } from "../src/operator/quick-turn.ts";

test("a hardware description keeps both component names without prompting for price alerts", () => {
  for (const words of [
    "లెనోవో ఆ లెనోవో ఎల్ఓక్యూ రైజన్ 7 ఆర్టీఎక్స్ 4050 ల్యాప్టాప్ గురించి చెప్పండి.",
    "Tell me about Lenovo LOQ Ryzen 7 RTX 4050",
    "Lenovo LOQ Ryzen 7 RTX4050 laptop specs",
  ]) {
    const req = quickTask(words);
    assert.equal(req?.siteId, "web", words);
    assert.ok(req?.readOnlyWeb);
    assert.match(req.goal, /Lenovo LOQ Ryzen 7 RTX 4050/i);
    assert.ok(!isShopPrice(req.goal));
  }
  assert.match(quickTask("HP Victus Ryzen 5 RTX 3050 specifications")?.goal ?? "", /HP Victus Ryzen 5 RTX 3050/);
});
test("a channel name stays intact, with no carry-over from shopping", () => {
  for (const words of ["మోహన్ టెక్ ఇన్ తెలుగు గురించి.", "Tell me about Mohan Tech in Telugu"]) {
    const task = quickTask(words);
    assert.equal(task?.siteId, "web");
    assert.match(task?.goal ?? "", /Mohan Tech in Telugu/i);
    assert.ok(task?.readOnlyWeb);
  }
  for (const other of [
    "Lenovo LOQ Ryzen 7 RTX 4050 price",
    "Call me about Lenovo LOQ Ryzen 7 RTX 4050",
    "call Tech in Telugu",
    "Lenovo LOQ Ryzen 7 RTX 4050 ధర ఎంత",
    "మోహన్ టెక్ ఇన్ తెలుగు గురించి రేపు ఫోన్ చెయ్యి",
  ])
    assert.equal(quickTask(other), null, other);
});

test("a more precise channel name supersedes the active search without another model turn", async (t) => {
  const network = t.mock.method(globalThis, "fetch", async () => {
    throw Error("No provider calls");
  });
  const call = new Call(languageById("te"), () => {}, {}, undefined, { silent: true });
  t.after(() => call.end("test", false));
  const state = call as unknown as {
    task: AbortController;
    asked: Task;
    turns: Promise<void>;
    lookUp: (task: Task) => Promise<void>;
  };
  state.asked = { siteId: "web", goal: "Who is Ravi Takka?" };
  const first = (state.task = new AbortController());
  const seen: Task[] = [];
  state.lookUp = async (task) => {
    seen.push(task);
  };
  call.heard("Ravi Tech in Telugu గురించి.", false);
  await state.turns;
  assert.equal(first.signal.aborted, true);
  assert.equal(network.mock.callCount(), 0);
  assert.equal(seen.length, 1);
  assert.match(seen[0]!.goal, /Ravi Tech in Telugu channel/i);
});
