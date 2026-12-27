import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { Exchange } from "../src/exchange.ts";
import { answerDeps, prepare } from "../src/operator/answer.ts";
import { isShopPrice } from "../src/operator/prices.ts";
import { returnChoice } from "../src/operator/quick-turn.ts";
import { Routes } from "../src/operator/routes.ts";
import { CROP_READING, CROP_SEARCH, cropBrand, firstLeads, namesBrand } from "../src/sarvam/scout.ts";

/** "Find it, and then call me": the search for it, the yes to the call, and what is saved. */
const OWNER = { kind: "phone", id: "test-only" } as const;
const realFetch = globalThis.fetch;
before(() => {
  process.env.SARVAM_API_KEY = "test-key";
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { input?: string; questions?: Record<string, unknown> };
    if (String(url).endsWith("/v2/systemone"))
      return Response.json({
        answers: Object.fromEntries(Object.keys(body.questions!).map((id) => [id, { noul: 0.03 }])),
        usage: { input_tokens: 1 },
      });
    if (body.input) return Response.json({ translated_text: body.input });
    return Response.json({
      choices: [{ message: { content: "Yes." } }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
});

function caller(language: string) {
  const spoken: string[] = [];
  const exchange = new Exchange(null, async () => assert.fail("nobody is rung during a test"));
  const call = new Call(
    languageById(language),
    (event: CallEvent) => {
      if (event.type === "operator" && !event.passing) spoken.push(event.text);
    },
    {},
    undefined,
    { silent: true, requireCallbackConsent: true, owner: OWNER, keeper: exchange.keeper },
  );
  return { call, spoken, saved: () => exchange.keeper.of(OWNER) };
}

const brands: [string, string][] = [
  ["What are the uses of Amistad Top fungicide?", "Amistad Top"],
  ["What are the uses of Amistar Top Fungicide?", "Amistar Top"],
  ["What is the fungicide Amistar Top used for?", "Amistar Top"],
  ["What is Safe fungicide used for in chilli?", "Safe"],
  ["Can Coragen insecticide be sprayed on tomato?", "Coragen"],
  ["What are the uses of Syngenta Amistar Top fungicide?", "Amistar Top"],
  ["What is the dose of Amistar Top 325 SC fungicide for chilli?", "Amistar Top"],
  ["How is Imidacloprid 17.8 SL insecticide used?", "Imidacloprid"],
  ["Is Coragen insecticide banned in India?", "Coragen"],
  ["What is the dose of urea fertilizer for paddy?", ""],
  ["What is the dose of MOP fertilizer for paddy?", ""],
  ["Which fertilizer is good for cotton?", ""],
  ["What Fertilizer suits maize?", ""],
  ["What is the subsidy on fertilizer?", ""],
  ["What is the Andhra Pradesh fertilizer subsidy?", ""],
  ["Where is the nearest Government fertilizer shop?", ""],
  ["Is there a PM Kisan fertilizer scheme?", ""],
  ["Who is Ramana Kommula?", ""],
];
test("the brand of a crop product is found in a question, and nothing else is taken for one", () => {
  for (const [goal, brand] of brands) assert.equal(cropBrand(goal), brand, goal);
  // The rule for the reader must not make a shop price out of the question.
  for (const [goal] of [...brands, ["What is the price of Amistar Top fungicide?"] as const])
    assert.equal(isShopPrice(goal + CROP_READING), isShopPrice(goal), goal);
});

test("a name that sounds almost the same is that product, and any other name is not", () => {
  const same: [string, string][] = [
    ["AMISTAR TOP (Azoxystrobin)", "Amistad Top"],
    ["Fungicide | https://a.example.org/p/amistar-top-1-l", "Amistad Top"],
    ["Saaf by UPL", "Safe"],
    ["Coragen Insecticide 18.5% SC", "Cora Gen"],
    ["Bio Vita Liquid seaweed", "Biovita"],
    ["Dithane M-45 (Mancozeb)", "Dithane M-45"],
  ];
  for (const [text, brand] of same) assert.ok(namesBrand(text, brand), `${text} is ${brand}`);
  const other: [string, string][] = [
    ["Harvest Top liquid feed", "Amistad Top"],
    ["Contact us at the top of the page", "Amistad Top"],
    ["Top fungicides of 2026", "Amistad Top"],
    ["Dithane Z-78 (Zineb 75% WP)", "Dithane M-45"],
    ["Fungicide | Kisan Store", "Score"],
    ["Compost Super", "Combat Super"],
  ];
  for (const [text, brand] of other) assert.ok(!namesBrand(text, brand), `${text} is not ${brand}`);
});

test("a crop product is searched for by its sound, and an answer has to name it", async () => {
  const goal = "What are the uses of Amistad Top fungicide?";
  const results = (...titles: string[]) => [
    {
      type: "dynamic-tool",
      output: { results: titles.map((title, n) => ({ url: `https://${n}.example.org/x`, title })) },
    },
  ];
  assert.deepEqual(
    firstLeads(results("Harvest Top", "Amistar Top fungicide", "Compost Top"), goal).map((one) => one.title),
    ["Amistar Top fungicide"],
  );
  const searched: string[] = [];
  const routes = new Routes(null);
  const pages = [{ url: "https://a.example.org/amistar", title: "Amistar Top", shows: "" }];
  const deps = answerDeps({
    findPages: async (question) => {
      searched.push(question);
      return pages;
    },
    findArticle: async () => null,
    routes,
  });
  const ready = await prepare({ goal, siteId: "web", readOnlyWeb: true }, deps);
  assert.equal(searched[0], goal + CROP_SEARCH);
  assert.equal(ready.goal, goal + CROP_READING);
  assert.equal(
    (await prepare({ goal: "Who wrote Malapalli?", siteId: "web", readOnlyWeb: true }, deps)).goal,
    "Who wrote Malapalli?",
  );
});

test("only clear words about searching and calling are a plain yes", () => {
  for (const words of [
    "సరే, వెతికి దొరికాక ఫోన్ చేయండి",
    "వెతికిన తర్వాత నాకు కాల్ చెయ్యండి",
    "లేదు, ఫోన్ కట్ చేసి వెతికాక మళ్ళీ కాల్ చేయండి",
    "ठीक है, ढूँढकर फोन कर देना",
  ])
    assert.equal(returnChoice(words), "accept", words);
  // The model reads these. A list of words cannot tell what the "no" belongs to, or whether a phone is to be found.
  for (const words of [
    "వర్షం వస్తే ఫోన్ చేయండి",
    "గంట తర్వాత వెతికి ఫోన్ చేయండి",
    "గుంటూరు ధర వెతికి ఫోన్ చేయండి",
    "ఫోన్ వద్దు, వెతికి అప్డేట్ చేయండి",
    "search the price of gold and call me",
    "search and find me a phone",
    "don't search now, call me back",
    "मुझे अच्छा फोन ढूंढ दो",
    "फोन ढूंढकर दो",
    "फोन की खोज करो",
    "बारिश देखकर फोन करना",
  ])
    assert.equal(returnChoice(words), null, words);
  for (const words of ["ఫోన్ చేయొద్దు", "don't call me back", "नहीं, फोन मत करो"])
    assert.equal(returnChoice(words), "decline", words);
});

test("an answer that exists already is searched for at once, and an event is waited for", async () => {
  const args = {
    say: "",
    goal: "What is neem oil used for?",
    search: "",
    local: "",
    state: "",
    site_id: "web",
    item: "",
    about: "the uses of neem oil",
    number: 0,
    per: "other",
  };
  for (const [test, kind] of [
    ["answer", "answer"],
    ["happens", "condition"],
  ] as const) {
    const { call, spoken, saved } = caller("en");
    await (call as unknown as { promise(name: string, args: object, signal: AbortSignal): Promise<void> }).promise(
      "call_me_when",
      { ...args, test },
      new AbortController().signal,
    );
    const [watch] = saved();
    assert.equal(watch?.kind, kind);
    assert.equal(watch?.task?.goal, args.goal);
    assert.equal(watch?.condition === undefined, test === "answer");
    assert.match(
      spoken.join(" "),
      test === "answer" ? /look for the uses of neem oil now, and ring you with the answer/ : /keep checking/,
    );
    call.end("done", false);
  }
  // A number or an open offer about a lower price needs its own question first.
  for (const [more, offer] of [
    [{ number: 2000, about: "onion in Gondal goes below 2000 rupees" }, 0],
    [{ item: "Galaxy Buds4 Pro", about: "Galaxy Buds4 Pro gets cheaper" }, Date.now() + 60_000],
  ] as const) {
    const { call, saved } = caller("en");
    Object.assign(call, { dropOffer: offer, dropAnswer: "Galaxy Buds4 Pro costs 19,999 rupees." });
    await (call as unknown as { promise(name: string, args: object, signal: AbortSignal): Promise<void> }).promise(
      "call_me_when",
      { ...args, ...more, test: "answer" },
      new AbortController().signal,
    );
    assert.equal(saved().length, 0);
    call.end("done", false);
  }
});
