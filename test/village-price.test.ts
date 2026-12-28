import assert from "node:assert/strict";
import { test } from "node:test";
import { Call } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { answerTask } from "../src/operator/answer.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import type { Judge } from "../src/operator/gate.ts";
import { marketAlert } from "../src/operator/markets.ts";
import type { Task } from "../src/operator/navigator.ts";
import { priceScopeProblem, scopedStatePrice, statePage, statePriceWords } from "../src/operator/prices.ts";
import { Routes } from "../src/operator/routes.ts";
import { isoDay } from "../src/when.ts";

const place = { name: "Dommeru", state: "Andhra Pradesh", district: "West Godavari" };
const url = statePage(place.state);
const request: Task = {
  goal: "Brinjal price in Dommeru",
  siteId: "mandis",
  search: "Dodmeru",
  item: "Brinjal",
  words: "దొమ్మేరు వంకాయ రేటు ఎంత?",
  local: "దొమ్మేరు",
  state: place.state,
};

// A synthetic table in the source's format. No calls to a site or a voice provider.
async function read(task: Task) {
  const date = new Date(isoDay(Date.now())).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const text = [
    "Andhra Pradesh today's Vegetable Price",
    "Select Date: < " + date,
    "Vegetable Price Retail Price Units",
    "Brinjal ₹20.50 ₹22 - 25 1kg",
  ].join("\n");
  let closed = false;
  const browser = {
    visibleDocument: async () => ({ url, text }),
    close: async () => {
      closed = true;
    },
  } as unknown as OperatorBrowser;
  const result = await answerTask(
    { ...task, light: true },
    {
      signal: new AbortController().signal,
      emit: () => {},
      ask: async () => assert.fail("one matching village"),
      confirm: async () => assert.fail("read only"),
    },
    {
      findPlaces: async (name) => (name.toLowerCase() === "dommeru" ? [place] : []),
      findClosest: async () => null,
      findPrice: async (p) => {
        assert.equal(p.name, place.name);
        return { url, note: "State estimate", browser };
      },
      navigator: {
        open: async () => assert.fail("already open"),
        think: async () => assert.fail("must use the structured row"),
        judge: (async () => ({ unfit: 0, supported: 1, planted: 0 })) as unknown as Judge,
      },
      routes: new Routes(null),
    },
  );
  assert.equal(result.status, "done");
  assert.equal(closed, true);
  return result;
}

test("a local vegetable request names the gap before any statewide amount in three languages", async () => {
  const found = await read(request);
  assert.match(found.answer, /couldn't verify a local price for Dommeru\..*Andhra Pradesh state is ₹20.5 per kg/);
  assert.ok(found.quotes.every((q) => !q.includes("Dommeru")));
  assert.match(statePriceWords(found, "te")!, /^దొమ్మేరులో వంకాయ ధరను నిర్ధారించలేకపోయాను.*ఆంధ్రప్రదేశ్ రాష్ట్రవ్యాప్తంగా.*₹20.5.*₹22.*₹25/);
  assert.match(statePriceWords(found, "hi")!, /^Dommeru.*स्थानीय भाव.*पूरे आंध्र प्रदेश.*₹20.5.*₹22.*₹25/);
  assert.match(statePriceWords(found, "en")!, /Dommeru.*Andhra Pradesh.*Vegetable Market Price/);
  assert.equal(
    marketAlert({ task: request, about: request.goal, condition: { test: "above", number: 10, per: "kg" } }, found)
      ?.met,
    false,
  );
});

test("the original script still selects the village when planning omitted its English spelling", async () => {
  const found = await read({ ...request, search: "" });
  assert.equal(found.priceGap?.place, place.name);
  const localClaim = found.answer
    .split(". On ")
    .at(-1)!
    .replace("Andhra Pradesh state", "Dommeru, Andhra Pradesh state");
  assert.match(
    priceScopeProblem(request.goal, localClaim, found.quotes, url, place.state, new Date(), place.name)!,
    /local price is unverified/,
  );
});

test("the phone operator keeps the scope warning in the first spoken sentence without another voice or model request", async (t) => {
  const found = await read(request);
  const external = t.mock.method(globalThis, "fetch", async () =>
    assert.fail("no further requests for a verified local fallback"),
  );
  const said: string[] = [];
  const call = new Call(
    languageById("te"),
    (event) => {
      if (event.type === "operator" && !event.passing) said.push(event.text);
    },
    {},
    undefined,
    { silent: true },
  );
  t.after(() => call.end("test", false));
  const turn = call as unknown as {
    untold: string;
    asked: Task;
    tellResult(found: object, goal: string): Promise<void>;
  };
  turn.asked = request;
  turn.untold = "wording";
  await turn.tellResult(found, request.goal);
  assert.equal(external.mock.callCount(), 0);
  assert.equal(said.length, 1);
  assert.match(said[0]!, /^దొమ్మేరులో వంకాయ ధరను నిర్ధారించలేకపోయాను.*ఆంధ్రప్రదేశ్ రాష్ట్రవ్యాప్తంగా.*₹20.5.*₹22.*₹25/);
});

test("a state retail fallback preserves the range and excludes the market amount", async () => {
  const found = await read({ ...request, words: "దొమ్మేరు వంకాయ రిటైల్ ధర" });
  for (const language of ["en", "hi", "te"]) {
    const spoken = statePriceWords(found, language)!;
    assert.doesNotMatch(spoken, /₹20/);
    assert.match(spoken, /₹22.*₹25/);
  }
  assert.equal(statePriceWords({ ...found, quotes: [...found.quotes, "Brinjal ₹22 ₹25 - 28 1kg"] }, "te"), null);
  assert.equal(statePriceWords({ ...found, url: "https://example.org/" }, "te"), null);
  assert.equal(statePriceWords({ ...found, answer: found.answer.replace("₹22", "₹23") }, "te"), null);
  assert.equal(scopedStatePrice(found, { ...request, search: place.state, local: "" }), null);
  assert.equal(
    scopedStatePrice(
      { ...found, url: "https://mandibhavindia.in/en/mandi/andhra-pradesh/west-godavari/dommeru" },
      request,
    ),
    null,
  );
});
