import assert from "node:assert/strict";
import { test } from "node:test";
import { answerDeps, prepare } from "../src/operator/answer.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import { findArticle } from "../src/operator/encyclopedia.ts";
import { excerpt } from "../src/operator/excerpt.ts";
import type { Judge } from "../src/operator/gate.ts";
import { type Ask, placeOnMap } from "../src/operator/hospitals.ts";
import { Routes } from "../src/operator/routes.ts";
import { readPages, SIDE_BY_SIDE, SideBySide } from "../src/operator/together.ts";
import type { ChatRequest, Tool } from "../src/sarvam/chat.ts";
import { isPage, leadsFrom } from "../src/sarvam/scout.ts";

const lead = (name: string) => ({ url: `https://example.org/${name}`, title: name, shows: "" });

test("a long page is cut to the whole lines that speak about the question", () => {
  const filler = Array.from(
    { length: 400 },
    (_, index) => `Paragraph ${index} talks about the history of farming in many states.`,
  );
  const lines = [
    ...filler.slice(0, 300),
    "Eligible families get ₹6,000 every year in three parts.",
    "The families must have land in their own name.",
    ...filler.slice(300),
  ];
  const cut = excerpt(lines.join("\n"), "How much money do families get every year?", 1500);
  assert.ok(cut.length <= 1600);
  assert.match(cut, /₹6,000 every year/);
  assert.ok(
    cut.split("\n").every((line) => line === "[…]" || lines.includes(line)),
    "every line can be found on the page again",
  );
  assert.equal(excerpt("A short page.", "anything", 1500), "A short page.");
  const prize = excerpt([...filler, "The reward is a laptop.", ...filler].join("\n"), "What is the prize?", 800);
  assert.match(prize, /The reward is a laptop/, "pages use other words for the same thing");
});

test("only the subject goes to the encyclopedia, and a failure is just no article", async () => {
  let asked = "";
  const get = (async (url: URL) => {
    asked = String(url);
    const pages = {
      7: { title: "Telangana (disambiguation)", index: 1, pageprops: { disambiguation: "" } },
      8: { title: "List of chief ministers of Telangana", index: 3 },
      9: { title: "Chief Minister of Telangana", index: 2 },
    };
    return Response.json({ query: { pages } });
  }) as unknown as typeof fetch;
  assert.equal(
    (await findArticle("Telangana chief minister", undefined, get))?.url,
    "https://en.wikipedia.org/wiki/Chief_Minister_of_Telangana",
  );
  assert.match(asked, /srsearch=Telangana\+chief\+minister/);
  assert.equal(
    await findArticle("Telangana", undefined, (async () => new Response("", { status: 503 })) as never),
    null,
  );
  assert.equal(
    await findArticle("Telangana", undefined, (async () => Response.json({ batchcomplete: "" })) as never),
    null,
  );
  assert.equal(await findArticle("ab", undefined, (() => assert.fail("too short to search")) as never), null);
});

test("files that a browser cannot read are never opened as a page", () => {
  for (const url of [
    "https://a.gov.in/x.pdf",
    "https://a.gov.in/x.PDF?download=1",
    "https://a.org/list.xlsx",
    "https://a.org/form.docx#p2",
  ])
    assert.equal(isPage(url), false, url);
  for (const url of [
    "https://a.gov.in/",
    "https://a.org/pdf-guide",
    "https://a.org/x.html",
    "https://a.org/x.aspx?id=1",
  ])
    assert.equal(isPage(url), true, url);
  const parts = [
    {
      type: "tool_result",
      output: {
        results: [
          { url: "https://a.org/x.pdf", title: "x" },
          { url: "https://a.org/x", title: "x" },
        ],
      },
    },
  ];
  assert.deepEqual(
    leadsFrom(parts as never).map((one) => one.url),
    ["https://a.org/x"],
  );
});

/** Pages that load after a set time. A negative time is a page that never opens. */
function websites(times: Record<string, number>) {
  let opened = 0,
    closed = 0;
  const launch = async () => {
    opened += 1;
    let url = "";
    return {
      goto: async (address: string) => {
        url = address;
        const ms = times[address.split("/").at(-1)!]!;
        await new Promise((resolve) => setTimeout(resolve, Math.abs(ms)));
        if (ms < 0) throw new Error("no answer");
      },
      visibleDocument: async () => ({ url, text: `This page is called ${url} and has enough words on it to be read.` }),
      close: async () => {
        closed += 1;
      },
    } as unknown as OperatorBrowser;
  };
  return { launch, count: () => ({ opened, closed }) };
}
const fit = (async () => ({ unfit: 0 })) as Judge;

test("a slow or broken website never holds up the ones that are ready, and every page is closed", async () => {
  const sites = websites({ quick: 5, slow: 400, broken: -10 });
  const problems: string[] = [];
  const side = new SideBySide([lead("quick"), lead("slow"), lead("broken")], sites.launch, fit, (one, problem) =>
    problems.push(`${one.title} ${problem}`),
  );
  assert.deepEqual(
    (await side.next(60)).map((page) => page.lead.title),
    ["quick"],
  );
  assert.deepEqual(problems, ["broken did not open"]);
  assert.deepEqual(
    (await side.next(60)).map((page) => page.lead.title),
    ["slow"],
  );
  assert.deepEqual(await side.next(60), [], "there are no more");
  await side.close();
  assert.deepEqual(sites.count(), { opened: 3, closed: 3 });
});

test("hanging up closes a page that is still loading, and an unsuitable website is never read", async () => {
  const sites = websites({ a: 5, b: 80 });
  const judge = (async (state: string) => ({ unfit: /example\.org/.test(state) ? 1 : 0 })) as unknown as Judge;
  const problems: string[] = [];
  const side = new SideBySide([lead("a"), lead("b")], sites.launch, judge, (one, problem) =>
    problems.push(`${one.title} ${problem}`),
  );
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual(problems, ["a is not suitable for callers"]);
  await side.close();
  await new Promise((resolve) => setTimeout(resolve, 90));
  assert.deepEqual(sites.count(), { opened: 2, closed: 2 });
  assert.ok(SIDE_BY_SIDE <= 4, "a small server has little memory");
});

test("one reading covers all open pages and says which one it used", async () => {
  const finish: Tool = {
    type: "function",
    function: {
      name: "finish",
      description: "",
      parameters: {
        type: "object",
        additionalProperties: false,
        required: ["answer", "quotes"],
        properties: { answer: { type: "string" }, quotes: { type: "array", items: { type: "string" } } },
      },
    },
  };
  const pages = ["one", "two"].map((name) => ({
    lead: lead(name),
    browser: {} as OperatorBrowser,
    url: lead(name).url,
    text: `Text of page ${name}.`,
  }));
  const asked: ChatRequest[] = [];
  const think = (name: string, args: object) => async (request: ChatRequest) => {
    asked.push(request);
    return { text: "", calls: [{ id: "1", name, args }], raw: { role: "assistant", content: null } } as never;
  };
  const read = await readPages(
    "Which page?",
    "",
    pages,
    think("finish", { page: 2, answer: "Page two.", quotes: ["Text of page two."] }),
    finish,
    "s",
  );
  assert.equal(read.page, pages[1]);
  assert.equal(read.answer, "Page two.");
  assert.match(JSON.stringify(asked[0]!.messages), /Text of page one.*Text of page two/s);
  assert.equal((await readPages("Which page?", "", pages, think("not_here", { page: 1 }), finish, "s")).answer, null);
  assert.equal(
    (await readPages("Which page?", "", pages, think("finish", { page: 9, answer: "" }), finish, "s")).answer,
    null,
  );
});

const spot = (name: string, lat: number, state: string, importance = 0.2) => ({
  name,
  lat: String(lat),
  lon: "80",
  osm_type: "node",
  osm_id: 1,
  display_name: name,
  type: "village",
  importance,
  address: { state, state_district: `${state} district` },
});

test("the map finds a village only when a single place can be meant", async () => {
  const on = (rows: object[]): Ask => (async () => rows) as never;
  const home = ["Andhra Pradesh", "Telangana"];
  assert.deepEqual(
    await placeOnMap(["dommeru"], home, on([spot("Dommeru", 17, "Andhra Pradesh"), spot("Dommeru", 25, "Bihar")])),
    { name: "Dommeru", district: "Andhra Pradesh district", state: "Andhra Pradesh" },
  );
  assert.equal(
    await placeOnMap(["rampur"], home, on([spot("Rampur", 17, "Andhra Pradesh"), spot("Rampur", 19, "Telangana")])),
    null,
  );
  assert.equal(
    (
      await placeOnMap(
        ["rampur"],
        home,
        on([spot("Rampur", 17, "Andhra Pradesh"), spot("Rampur", 19, "Telangana", 0.5)]),
      )
    )?.state,
    "Telangana",
    "a known town wins",
  );
  assert.equal(await placeOnMap(["dommeru"], home, on([spot("Kovvur", 17, "Andhra Pradesh")])), null);
  assert.equal(await placeOnMap(["dommeru"], [], (() => assert.fail("no state to look in")) as never), null);
});

test("a reporting market in one state cannot choose between two villages of the same name", async () => {
  const odisha = { name: "Gondal", district: "Koraput", state: "Odisha" },
    gujarat = { name: "Gondal", district: "Rajkot", state: "Gujarat" };
  const mandi = "https://mandibhavindia.in/en/mandi/gujarat/rajkot/gondal",
    state = (name: string) => `https://vegetablemarketprice.com/market/${name}/today`;
  const run = async (task: object, places = [odisha, gujarat], sells = true) => {
    const asked: string[] = [],
      closed: string[] = [];
    const ready = await prepare(
      {
        goal: "Price of onion in Gondal",
        siteId: "prices",
        search: "Gondal",
        item: "Onion",
        home: ["Andhra Pradesh"],
        ...task,
      },
      answerDeps({
        routes: new Routes(null),
        findPages: async () => [],
        findPlaces: async () => places,
        findPrice: async (place) => {
          asked.push(place.state);
          return {
            url: place.state === "Gujarat" && sells ? mandi : state(place.state.toLowerCase()),
            note: place.state,
            browser: { close: async () => void closed.push(place.state) } as never,
          };
        },
      }),
    );
    return { start: ready.start, clarify: ready.clarify, first: ready.places?.[0]?.state, asked, closed };
  };
  const found = await run({});
  assert.deepEqual([found.start, found.asked, found.closed], [undefined, [], []]);
  assert.match(found.clarify!, /Which state.*Odisha or Gujarat/);
  assert.deepEqual(
    (await run({ goal: "Price of onion in Gondal, Odisha" })).asked,
    ["Odisha"],
    "the caller named the state",
  );
  // "Which state is Khanna in?" is a strange question to a Punjabi caller. The answer names the state instead.
  assert.deepEqual((await run({ home: ["Odisha"] })).asked, ["Odisha"], "their language is spoken in one of the two");
  assert.deepEqual((await run({ home: ["Odisha", "Gujarat"] })).asked, [], "or in both, and then it decides nothing");
  assert.deepEqual((await run({ state: "Gujarat" })).asked, [], "a model's guess is not enough");
  assert.deepEqual((await run({ words: "Gondal in Rajkot district" })).asked, ["Gujarat"]);
  const none = await run({}, [odisha, gujarat], false);
  assert.deepEqual([none.start, none.asked, none.closed], [undefined, [], []]);
  assert.deepEqual((await run({}, [gujarat, odisha])).asked, [], "independent of directory order");
});

test("when the post office list is silent, the village is found on the map instead", { timeout: 9000 }, async () => {
  const place = { name: "Dommeru", district: "East Godavari", state: "Andhra Pradesh" };
  const deps = answerDeps({
    routes: new Routes(null),
    findPages: async () => [],
    findPrice: async () => null,
    findClosest: async () => assert.fail("a silent service is not asked again"),
    findPlaces: () => new Promise((resolve) => setTimeout(() => resolve([]), 6000).unref()),
    findOnMap: async () => place,
    findForecast: async () => null,
  });
  const began = Date.now();
  const ready = await prepare(
    { goal: "Rain in Dommeru tomorrow", siteId: "villageweather", search: "Dommeru", home: ["Andhra Pradesh"] },
    deps,
  );
  assert.deepEqual(ready.places, [place]);
  assert.ok(Date.now() - began < 5500);
});
