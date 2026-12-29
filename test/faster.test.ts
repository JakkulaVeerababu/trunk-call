import assert from "node:assert/strict";
import { test } from "node:test";
import { Call, type CallEvent } from "../src/call.ts";
import { clearly } from "../src/clearly.ts";
import { languageById } from "../src/config.ts";
import { Exchange } from "../src/exchange.ts";
import { answerDeps, prepare } from "../src/operator/answer.ts";
import { betweenAnswer, betweenPage, stationCode, trainRows } from "../src/operator/between.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import type { Judge } from "../src/operator/gate.ts";
import { priceColumnProblem } from "../src/operator/market-data.ts";
import { runTask, type TaskHooks } from "../src/operator/navigator.ts";
import { statePriceAnswer } from "../src/operator/prices.ts";
import { Routes } from "../src/operator/routes.ts";
import { schemeAnswer } from "../src/operator/schemes.ts";
import { SideBySide } from "../src/operator/together.ts";
import { townNamed, towns } from "../src/operator/towns.ts";
import { firstLeads, personIn } from "../src/sarvam/scout.ts";

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const hooks = (): TaskHooks & { steps: string[] } => {
  const steps: string[] = [];
  return {
    steps,
    emit: (event) => void (event.type === "step" && steps.push(event.text)),
    ask: async () => assert.fail("no question"),
    confirm: async () => assert.fail("no consent"),
    signal: new AbortController().signal,
  };
};
const agree = (async () => ({ unfit: 0, supported: 1, planted: 0 })) as unknown as Judge;
const reply = (name: string, args: object) =>
  ({ text: "", calls: [{ id: "1", name, args }], raw: { role: "assistant", content: null } }) as never;

test("a site that is heard as setter is Twitter, but only when a post is meant", () => {
  assert.equal(clearly("సెటర్ లో తాజా పోస్ట్ ఏంటి?", "te"), "ట్విట్టర్ లో తాజా పోస్ట్ ఏంటి?");
  assert.equal(clearly("What is the latest post on sweater?", "en"), "What is the latest post on Twitter?");
  assert.equal(clearly("स्वेटर पर नई पोस्ट क्या है", "hi"), "ट्विटर पर नई पोस्ट क्या है");
  for (const words of [
    "స్వెటర్ ధర ఎంత?",
    "The waiter was kind",
    "Where can I buy a sweater?",
    "వెయిటర్ పోస్టులకు ఎప్పుడు దరఖాస్తు చేయాలి?",
    "What is the salary for a waiter post in the hotel?",
    "పోస్ట్ ఆఫీస్ దగ్గర స్వెటర్ దొరుకుతుందా?",
    "वेटर की पोस्ट के लिए आवेदन कैसे करें",
  ])
    assert.equal(clearly(words, "te"), words);
});

test("the first search results are used when they are about the right thing", () => {
  const part = (...results: { url: string; title?: string; highlights?: string[] }[]) => [
    { type: "dynamic-tool", output: { results } },
  ];
  const leads = firstLeads(
    part(
      { url: "https://www.linkedin.com/in/someone", title: "Someone" },
      {
        url: "https://news.example.org/a",
        title: "News",
        highlights: ["# Heading\n| Name | Post |\n| --- | --- |\n| Asha | Collector |"],
      },
      { url: "https://gudur.ap.gov.in/", title: "Office" },
      { url: "https://example.org/list.pdf", title: "A file" },
    ),
    "Who is the collector of Gudur?",
  );
  assert.deepEqual(
    leads.map((lead) => new URL(lead.url).hostname),
    ["gudur.ap.gov.in", "news.example.org", "www.linkedin.com"],
    "official first, closed ones last, no files",
  );
  assert.match(leads[1]!.text!, /Asha Collector/);
  assert.doesNotMatch(leads[1]!.text!, /[|#]/);
  const shops = part(
    ...[
      "https://www.ubuy.co.in/x",
      "https://www.amazon.in/x",
      "https://gadgets.example.org/x",
      "https://www.samsung.com/in/x",
    ].map((url) => ({ url, title: "Galaxy Buds4 Pro" })),
  );
  assert.deepEqual(
    firstLeads(shops, "What is the price of Samsung Galaxy Buds4 Pro in India?").map(
      (lead) => new URL(lead.url).hostname,
    ),
    ["www.samsung.com", "gadgets.example.org", "www.amazon.in", "www.ubuy.co.in"],
    "the maker first, importers last",
  );
  // A person's name is misheard in its vowels, not in its consonants.
  assert.deepEqual(personIn("Who is Ramana Kommula and what does he do?"), ["Ramana", "Kommula"]);
  assert.deepEqual(personIn("Who is the collector of Gudur?"), []);
  const people = part(
    { url: "https://a.example.org/x", title: "Kommu Vuori" },
    { url: "https://b.example.org/y", title: "Kammula Ramana, engineer" },
    { url: "https://c.example.org/ramanakammula", title: "Profile" },
  );
  assert.deepEqual(
    firstLeads(people, "Who is Ramana Kommula?").map((lead) => lead.url),
    ["https://b.example.org/y", "https://c.example.org/ramanakammula"],
  );
  assert.deepEqual(
    firstLeads(part({ url: "https://a.example.org/x", title: "Somebody else" }), "Who is Ramana Kommula?"),
    [],
    "then the search goes on",
  );
});

const page = (texts: Record<string, string>, delay: Record<string, number> = {}) => {
  let opened = 0,
    closed = 0;
  const visits: string[] = [];
  const open = async () => {
    opened += 1;
    let url = "about:blank",
      gone = false;
    return {
      goto: async (address: string) => {
        visits.push(address);
        await pause(delay[address] ?? 0);
        if (!(address in texts)) throw new Error("did not open");
        url = address;
      },
      visibleDocument: async () => ({ url, text: texts[url] ?? "" }),
      fullText: async () => texts[url] ?? "",
      pictureOf: async () => "",
      screenshot: async () => "",
      observe: async () => ({ url, title: "", text: texts[url] ?? "", elements: [], screenshot: "" }),
      blank: async () => {
        url = "about:blank";
      },
      close: async () => {
        closed += gone ? 0 : 1;
        gone = true;
      },
    } as unknown as OperatorBrowser;
  };
  return { open, visits, count: () => ({ opened, closed }) };
};

test("the parts that a search shows only point to a page, and the page has to prove the answer", async () => {
  const good = "https://good.example.org/",
    old = "https://old.example.org/";
  const leads = [
    { url: old, title: "Old", shows: "", text: "The collector is Asha Rao." },
    { url: good, title: "Good", shows: "", text: "The collector is Bala Rao." },
  ];
  const sites = page({
    [good]: "District office. The collector is Bala Rao. Office hours are ten to five.",
    [old]: "District office. The collector is now Bala Rao, who followed Asha Rao this year.",
  });
  const asked: string[] = [];
  const think = async (request: { messages: { content: unknown }[] }) => {
    asked.push(JSON.stringify(request.messages));
    return asked.length === 1
      ? reply("finish", { page: 1, answer: "The collector is Asha Rao.", quotes: ["The collector is Asha Rao."] })
      : reply("finish", { page: 2, answer: "The collector is Bala Rao.", quotes: ["The collector is Bala Rao."] });
  };
  const seen = hooks();
  const result = await runTask(
    { goal: "Who is the collector of the district?", siteId: "web", readOnlyWeb: true, leads, light: true },
    seen,
    { open: sites.open, think: think as never, judge: agree },
  );
  assert.equal(result.status, "done");
  assert.match((result as { answer: string }).answer, /Bala Rao/, "the older words were not on the page any more");
  assert.equal((result as { url: string }).url, good);
  await pause(20);
  assert.deepEqual(sites.count(), { opened: 2, closed: 2 });
  // Something that changes is never answered from what the search saw.
  asked.length = 0;
  await runTask(
    { goal: "What is the latest post of the district?", siteId: "web", readOnlyWeb: true, leads, light: true },
    hooks(),
    { open: sites.open, think: think as never, judge: agree },
  );
  assert.match(asked[0]!, /Office hours are ten to five/, "the live page is read at once");
});

test("a page that does not open is replaced by the next one", async () => {
  const lead = (name: string) => ({ url: `https://${name}.example.org/`, title: name, shows: "" });
  const sites = page({ "https://c.example.org/": "A page with enough text to be read by somebody." });
  const problems: string[] = [];
  const side = new SideBySide([lead("a"), lead("b")], sites.open, agree, (one) => problems.push(one.title), [
    lead("c"),
  ]);
  assert.deepEqual(
    (await side.next(20)).map((one) => one.lead.title),
    ["c"],
  );
  assert.deepEqual(problems, ["a", "b"]);
  await side.close();
  assert.deepEqual(sites.count(), { opened: 3, closed: 3 });
});

test("a quick page does not push aside the two best ones that still load", async () => {
  const lead = (name: string) => ({ url: `https://${name}.example.org/`, title: name, shows: "" });
  const texts = Object.fromEntries(
    "abc".split("").map((name) => [lead(name).url, `Page ${name} has enough text to be read by somebody.`]),
  );
  const names = async (delay: Record<string, number>) => {
    const sites = page(texts, Object.fromEntries(Object.entries(delay).map(([name, ms]) => [lead(name).url, ms])));
    const side = new SideBySide([lead("a"), lead("b"), lead("c")], sites.open, agree, () => {});
    const first = (await side.next()).map((one) => one.lead.title);
    await side.close();
    return first.toSorted().join("");
  };
  assert.deepEqual(
    await Promise.all([
      names({ a: 1700, b: 2600, c: 10 }),
      names({ a: 10, b: 2600, c: 20 }),
      names({ a: 5000, b: 5000, c: 10 }),
    ]),
    ["ac", "ac", "c"],
  );
});

const HEAD = "Trains from LUCKNOW NR (LKO) to NEW DELHI (NDLS) Railway Station";
const row = (
  number: string,
  name: string,
  departs: string,
  to: string,
  arrives: string,
  time: string,
  days = "Y Y Y Y Y Y Y",
) => [number, name, "LKO", departs, to, arrives, `${time}H`, ...days.split(" "), "3A"].join("\t");
const LIST = [
  HEAD,
  "No.\tName\tFrom\tDep.\tTo\tArr.\tTime\tSu\tMo\tTu\tWe\tTh\tFr\tSa",
  row("22541", "ANVT GARIB RATH", "01:05", "ANVT", "09:30", "08:25", "X Y X X X Y X"),
  row("82501", "TEJAS EXPRESS", "06:10", "NDLS", "12:25", "06:15", "Y Y X Y Y Y Y"),
  row("12003", "SHATABDI EXP", "15:30", "NDLS", "22:20", "06:50"),
  row("14205", "AYODHYA EXP", "22:00", "DLI", "07:00", "09:00"),
  row("12419", "GOMTI EXPRESS", "05:45", "NDLS", "14:55", "09:10"),
].join("\n");
const route = { from: "Lucknow", to: "Delhi" };
/** Sunday, 27 December 2026, one in the afternoon in India. */
const noon = new Date("2026-12-27T07:30:00Z");

test("trains between two cities come from their rows, for the right day and time of day", () => {
  assert.equal(trainRows(LIST).length, 5);
  const morning = betweenAnswer(route, "When is the morning train from Lucknow to Delhi?", LIST, noon)!;
  assert.match(
    morning.answer,
    /^Tomorrow in the morning, from Lucknow to Delhi: Gomti Express, number 12419, leaves Lucknow at 05:45.*Tejas Express, number 82501, leaves Lucknow at 06:10 and reaches Delhi at 12:25/,
    "the morning of today is over",
  );
  assert.doesNotMatch(morning.answer, /22541|12003|14205/);
  assert.match(
    morning.why,
    /Today is Sunday, and it is 13:00 now. Trains in the morning leave between 04:00 and 12:00/,
  );
  assert.match(
    betweenAnswer(route, "What is the first train from Lucknow to Delhi tomorrow morning?", LIST, noon)!.answer,
    /: Gomti Express, number 12419, leaves Lucknow at 05:45/,
    "01:05 is still the night",
  );
  assert.ok(
    morning.quotes.every((quote) => LIST.replace(/\s+/g, " ").includes(quote)),
    "every quote is on the page",
  );
  const tuesday = betweenAnswer(route, "Which trains go from Lucknow to Delhi on Tuesday morning?", LIST, noon)!;
  assert.match(tuesday.answer, /^On Tuesday in the morning/);
  assert.doesNotMatch(tuesday.answer, /82501/, "it does not run on Tuesday");
  assert.match(
    betweenAnswer(route, "What is the next train from Lucknow to Delhi?", LIST, noon)!.answer,
    /^Today, .*12003.*14205.*reaches Old Delhi at 07:00 the next day/,
  );
  assert.match(
    betweenAnswer(route, "What is the last train from Lucknow to Delhi today?", LIST, noon)!.answer,
    /14205/,
  );
  // Anything beyond the day and the time of day is for the model, which reads the whole list.
  for (const goal of [
    "What is the fare of the train from Lucknow to Delhi?",
    "Which platform does the train to Delhi use?",
    "Which trains from Lucknow to Delhi leave after 10 pm?",
    "Which trains reach Delhi before 9 am tomorrow?",
    "Which train reaches Delhi in the morning?",
    "When is the Shatabdi from Lucknow to Delhi?",
    "How many trains go from Lucknow to Delhi?",
    "Is the train from Lucknow to Delhi cancelled today?",
    "Which trains go from Lucknow to Delhi every day?",
    "Trains from Lucknow to Delhi next Sunday",
    "Trains from Lucknow to Delhi this weekend",
    "Trains from Lucknow to Delhi today or tomorrow",
    "Trains from Lucknow to Delhi on 29 January",
  ])
    assert.equal(betweenAnswer(route, goal, LIST, noon), null, goal);
  const later = betweenAnswer(
    route,
    "Which trains go from Lucknow to Delhi the day after tomorrow in the morning?",
    LIST,
    noon,
  )!;
  assert.match(later.answer, /^On Tuesday in the morning/);
  assert.doesNotMatch(later.answer, /82501/);
  assert.match(
    betweenAnswer(route, "Trains from Lucknow to Delhi on Tuesday 29 December in the morning", LIST, noon)!.answer,
    /^On Tuesday/,
  );
  assert.equal(betweenAnswer(route, "When is the morning train?", "Error. Please try again.", noon), null);
  // The night belongs to the evening before it, and an overnight train arrives on another day.
  const night = betweenAnswer(route, "Which trains go from Lucknow to Delhi tomorrow night?", LIST, noon)!;
  assert.match(night.answer, /14205, leaves Lucknow at 22:00 and reaches Old Delhi at 07:00 the next day/);
  assert.doesNotMatch(
    night.answer,
    /22541/,
    "it runs on Monday at 01:05, which is the night before, and not on Tuesday",
  );
  assert.match(
    betweenAnswer(
      route,
      "next train from Lucknow to Delhi tonight",
      LIST.replace("22:00", "23:50"),
      new Date("2026-12-27T18:05:00Z"),
    )!.answer,
    /^Today at night.*23:50.*Anand Vihar Garib Rath, number 22541, leaves Lucknow at 01:05 after midnight, so on Monday/,
  );
  // A station that we cannot name is never called by the city's name.
  assert.equal(
    betweenAnswer(
      route,
      "What is the last train from Lucknow to Delhi today?",
      LIST.replace("22:00\tDLI", "22:00\tXYZ"),
      noon,
    ),
    null,
  );
});

test("the list of trains opens at once, and only for cities whose station is known", async () => {
  assert.equal(stationCode("Vijayawada Junction"), "BZA");
  assert.equal(betweenPage(route)!.url, "https://etrain.info/trains/Lucknow-LKO-to-Delhi-NDLS");
  assert.equal(betweenPage({ from: "Lucknow", to: "Somewhere" }), null);
  const none = async () => assert.fail("nothing else is asked");
  const deps = answerDeps({
    routes: new Routes(null),
    findPages: none as never,
    findPlaces: none as never,
    findTimetable: none as never,
  });
  const ready = await prepare(
    { goal: "When is the morning train from Lucknow to Delhi?", siteId: "trains", route },
    deps,
  );
  assert.match(ready.start!, /LKO-to-Delhi-NDLS/);
  assert.ok(ready.read!(LIST));
});

test("where is a hospital uses its address reader before the general operator", async () => {
  const start = "https://nominatim.openstreetmap.org/ui/details.html?osmtype=N&osmid=7153345555";
  const street = "Civil Hospital Samana, Waraichan Road, Patiala district, Punjab";
  const sites = page({ [start]: street });
  const result = await runTask(
    {
      goal: "Where is the government hospital near Samana?",
      siteId: "places",
      start,
      light: true,
      read: (text) => (text.includes(street) ? { answer: street, quotes: [street] } : null),
    },
    hooks(),
    { open: sites.open, think: async () => assert.fail("the address is on the page"), judge: agree },
  );
  assert.equal(result.status, "done");
  assert.deepEqual(sites.count(), { opened: 1, closed: 1 });
});

test("a known page is read as text, without a picture, and the clicking operator takes over when that fails", async () => {
  const start = "https://etrain.info/trains/Lucknow-LKO-to-Delhi-NDLS";
  const sites = page({ [start]: LIST });
  const none = async () => assert.fail("no model is needed");
  const task = {
    goal: "When is the morning train from Lucknow to Delhi?",
    siteId: "etrain",
    start,
    route,
    light: true,
    read: (text: string) => betweenAnswer(route, "the morning train", text),
  };
  const result = await runTask(task, hooks(), { open: sites.open, think: none as never, judge: agree });
  assert.equal(result.status, "done");
  assert.deepEqual(sites.count(), { opened: 1, closed: 1 });
  let looks = 0;
  const lost = await runTask({ ...task, read: () => null }, hooks(), {
    open: sites.open,
    think: (async () =>
      ++looks === 1 ? reply("not_here", { page: 1 }) : reply("give_up", { reason: "It is not here." })) as never,
    judge: agree,
    search: async () => [],
  });
  assert.equal(lost.status, "failed");
  assert.ok(looks >= 2, "the operator looked at the page itself");
  await pause(20);
  assert.deepEqual(sites.count(), { opened: 2, closed: 2 });
});

test("a state's vegetable price is copied from its row and passes the price check", () => {
  const text = [
    "Andhra Pradesh today's Vegetable Price",
    "Select Date: < 27/Dec/2026",
    "Vegetable Price Retail Price Units",
    "Onion Big ₹30 ₹33 - 40 1kg",
    "Tomato ₹29 ₹32 - 38 1kg",
    "Brinjal ₹32 ₹35 - 42 1kg",
  ].join("\n");
  const found = statePriceAnswer("Tomato", text)!;
  assert.match(
    found.answer,
    /27 Dec 2026.*usual market price of Tomato in Andhra Pradesh state is ₹29 per kg.*retail price in shops is ₹32 to ₹38 per kg/,
  );
  assert.equal(priceColumnProblem(found.answer, found.quotes, text), null);
  assert.match(statePriceAnswer("Eggplant", text)!.answer, /₹32 per kg/, "the same vegetable under its other name");
  assert.equal(statePriceAnswer("Onion", text), null, "a big onion is another row");
  assert.equal(statePriceAnswer("Tomato", text.replace("Vegetable Price Retail Price Units", "")), null);
});

test("a big town is meant, unless they name another district or state", () => {
  assert.equal(townNamed("Guntur", "Andhra Pradesh", "Will it rain in Guntur tomorrow?")?.lat, 16.31);
  assert.equal(townNamed("Vizag")?.name, "Visakhapatnam");
  assert.equal(townNamed("Bangalore", "Karnataka")?.name, "Bengaluru");
  assert.equal(townNamed("Guntur", "Andhra Pradesh", "Will it rain in Guntur in Annamayya district?"), null);
  assert.equal(townNamed("Guntur", "Tamil Nadu"), null);
  assert.equal(townNamed("Dommeru", "Andhra Pradesh"), null);
  // Two states have a Berhampur, so where the caller lives decides.
  assert.equal(townNamed("Berhampur", "", "", ["West Bengal"]), null);
  assert.equal(townNamed("Berhampur", "", "", ["Odisha"])?.state, "Odisha");
  for (const { lat, lon, name } of towns()) assert.ok(lat > 8 && lat < 35 && lon > 68 && lon < 96, name);
});

test("how much a scheme pays is looked up, and who can get it comes from the saved guide", () => {
  for (const words of [
    "పీఎం కిసాన్ లో డబ్బులు ఎంత వస్తాయి?",
    "How much money does PM Kisan give?",
    "पीएम किसान में कितने पैसे मिलते हैं?",
  ])
    assert.equal(schemeAnswer(words, words.startsWith("H") ? "en" : words.startsWith("प") ? "hi" : "te"), null, words);
  assert.ok(schemeAnswer("Who can get PM Kisan?", "en"));
});

test("after a failed search a plain yes saves the callback, and nothing else does", () => {
  for (const [words, saved] of [
    ["అవును", 1],
    ["సరే", 1],
    ["వద్దు", 0],
    ["what is the time in Delhi", 0],
  ] as const) {
    const spoken: string[] = [];
    const exchange = new Exchange(null, async () => assert.fail("nobody is rung during a test"));
    const owner = { kind: "phone" as const, id: "test-only" };
    const call = new Call(
      languageById("te"),
      (event: CallEvent) => {
        if (event.type === "operator") spoken.push(event.text);
      },
      {},
      undefined,
      { silent: true, requireCallbackConsent: true, owner, keeper: exchange.keeper },
    );
    Object.assign(call, {
      offering: Date.now() + 60_000,
      unsolved: { task: { goal: "Who is the mayor of Guntur?", siteId: "web" } },
    });
    assert.equal(call.deciding(words), words !== "what is the time in Delhi", words);
    if (words !== "what is the time in Delhi") call.heard(words, false);
    assert.equal(exchange.keeper.of(owner).length, saved, words);
    // The same word later is no answer to that question any more.
    if (!saved) assert.equal(call.deciding("సరే"), words === "what is the time in Delhi");
    call.end("done", false);
  }
});

test("pages are closed when the caller hangs up or time runs out while the search still looks for more", async () => {
  const lead = (name: string) => ({ url: `https://${name}.example.org/`, title: name, shows: "" });
  const texts = Object.fromEntries(
    "abcdefgh"
      .split("")
      .map((name) => [lead(name).url, `Page ${name} has enough text, but not what they want to know.`]),
  );
  for (const how of ["hangs up", "late"]) {
    const sites = page(texts);
    const leads = Object.assign([lead("a"), lead("b")], { rest: new Promise<never[]>(() => {}) });
    const caller = new AbortController();
    const running = runTask(
      {
        goal: "Who is the collector of the district?",
        siteId: "web",
        readOnlyWeb: true,
        leads,
        light: true,
        timeoutMs: how === "late" ? 250 : 20_000,
      },
      { ...hooks(), signal: caller.signal },
      { open: sites.open, think: (async () => reply("not_here", { page: 1 })) as never, judge: agree },
    );
    const ended = running.then(
      (result) => result.status,
      () => "stopped",
    );
    await pause(150);
    if (how === "hangs up") caller.abort();
    assert.equal(await ended, how === "late" ? "failed" : "stopped");
    await pause(30);
    const { opened, closed } = sites.count();
    assert.equal(opened, closed, how);
  }
  // Never more pages at once than the small server can hold, and none of them twice.
  const sites = page(texts);
  let most = 0;
  const open = async () => {
    const browser = await sites.open();
    const { opened, closed } = sites.count();
    most = Math.max(most, opened - closed);
    return browser;
  };
  const leads = Object.assign("abcdefg".split("").map(lead), { rest: Promise.resolve([lead("h")]) });
  const result = await runTask(
    {
      goal: "Who is the collector of the district?",
      siteId: "web",
      readOnlyWeb: true,
      leads,
      light: true,
      timeoutMs: 20_000,
    },
    hooks(),
    {
      open,
      think: (async (request: { tools: { function: { name: string } }[] }) =>
        request.tools.some((tool) => tool.function.name === "give_up")
          ? reply("give_up", { reason: "Not found." })
          : reply("not_here", { page: 1 })) as never,
      judge: agree,
    },
  );
  assert.equal(result.status, "failed");
  assert.ok(most <= 5, `${most} pages at once`);
  assert.equal(new Set(sites.visits).size, sites.visits.length, "no page is opened twice");
  assert.equal(sites.visits.length, 8);
});

test("a train that runs both ways is asked about", async () => {
  const start = "https://etrain.info/train/x-12727/schedule";
  const sites = page({
    [start]: "GODAVARI EXP (12727) VISAKHAPATNAM to HYDERABAD Running Days: Daily and more text for the page.",
  });
  let first = "";
  await runTask(
    {
      goal: "What time does the Godavari Express leave Rajahmundry?",
      siteId: "etrain",
      start,
      hint: "It also runs the other way. If the caller did not say where they are going, use ask_caller to ask which way.",
      train: { train: "Godavari Express", from: "Rajahmundry", to: "" },
      light: true,
    },
    { ...hooks(), ask: async () => "towards Hyderabad" },
    {
      open: sites.open,
      judge: agree,
      think: (async (request: { tools: { function: { name: string } }[] }) => {
        first ||= request.tools.map((tool) => tool.function.name).join();
        return reply("give_up", { reason: "Enough for the test." });
      }) as never,
      search: async () => [],
    },
  );
  assert.match(first, /ask_caller/, "the model that can ask looks at it first");
});

test("when every website refuses robots, the search is asked once for others", async () => {
  const lead = (name: string) => ({ url: `https://${name}.example.com/`, title: name, shows: "" });
  const sites = page({
    "https://one-refuses.example.com/": "Access Denied. You don't have permission to access this page.",
    "https://two-refuses.example.net/": "Web Page Blocked! The page cannot be displayed. Contact the administrator.",
    "https://explains.example.org/": "You can change the address online or at a centre. The fee is ₹75.",
  });
  const asked: string[] = [];
  const result = await runTask(
    {
      goal: "How can I change the address?",
      siteId: "web",
      readOnlyWeb: true,
      light: true,
      leads: [lead("one-refuses"), { ...lead("two-refuses"), url: "https://two-refuses.example.net/" }],
    },
    hooks(),
    {
      open: sites.open,
      judge: agree,
      think: (async () =>
        reply("finish", {
          page: 1,
          answer: "You can change it online or at a centre for ₹75.",
          quotes: ["You can change the address online or at a centre.", "The fee is ₹75."],
        })) as never,
      search: (async (question: string) => {
        asked.push(question);
        return [{ ...lead("explains"), url: "https://explains.example.org/" }];
      }) as never,
    },
  );
  assert.equal(result.status, "done");
  assert.equal(asked.length, 1);
  assert.match(asked[0]!, /Not from example.com, example.net/);
});
