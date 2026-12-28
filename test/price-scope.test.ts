import assert from "node:assert/strict";
import { test } from "node:test";
import { answerDeps, answerTask, prepare } from "../src/operator/answer.ts";
import { currentPricePage, newestAge, priceScopeProblem, statePage, statePriceAnswer } from "../src/operator/prices.ts";
import { Routes } from "../src/operator/routes.ts";

const now = new Date("2026-12-25T06:00:00Z");
const place = { name: "Dommeru", district: "West Godavari", state: "Andhra Pradesh" };
const state = statePage(place.state);
const quotes = [
  "Andhra Pradesh today's Vegetable Price",
  "Select Date: < 25/Dec/2026",
  "Vegetable Price Retail Price Units",
  "Brinjal ₹32 ₹35 - 42 1kg",
];
const text = quotes.join("\n");
const market = "https://mandibhavindia.in/en/mandi/andhra-pradesh/west-godavari/dommeru";
const row = "Brinjal Hybrid ₹1,100 ₹1,600 ₹1,200 2026-12-24";

test("the retail question uses only shop prices and does not open a mandi", async () => {
  const goal = "What is the retail price of brinjal in Dommeru?";
  const opened: string[] = [];
  const page = await currentPricePage(
    place,
    "Brinjal",
    async (url) => {
      opened.push(url);
      return { text };
    },
    now,
    goal,
  );
  assert.deepEqual(opened, [state]);
  assert.equal(page?.url, state);
  const answer = statePriceAnswer("Brinjal", text, place.state, goal, now)!;
  assert.match(answer.answer, /25 Dec 2026.*retail.*Andhra Pradesh state.*₹35 to ₹42 per kg/);
  assert.doesNotMatch(answer.answer, /₹32/);
  assert.equal(priceScopeProblem(goal, answer.answer, answer.quotes, state, place.state, now), null);
  const localClaim = answer.answer.replace("Andhra Pradesh state", "Dommeru");
  assert.ok(priceScopeProblem(goal, localClaim, answer.quotes, state, place.state, now));
  assert.ok(priceScopeProblem(goal, answer.answer, [row], market, place.state, now));
  assert.ok(priceScopeProblem("Brinjal mandi rate", answer.answer, quotes, state, place.state, now));
  assert.ok(priceScopeProblem(goal, answer.answer, quotes, state, "Telangana", now));
});

test("an explicit mandi request never falls back to a state shop table", async () => {
  const opened: string[] = [];
  const page = await currentPricePage(
    place,
    "Brinjal",
    async (url) => {
      opened.push(url);
      return { text: url === state ? text : "" };
    },
    now,
    "What is the wholesale rate at Dommeru mandi?",
  );
  assert.equal(page, null);
  assert.equal(opened.length, 2);
  assert.ok(opened.every((url) => url !== state));
});

test("state quotes require one recent source date, the right crop, and the requested state", () => {
  const read = (body: string) => statePriceAnswer("Brinjal", body, place.state, "", now);
  for (const date of ["", "26/Dec/2026", "01/Dec/2026", "31/Nov/2026", "25/Dec/2026\n23/Dec/2026"])
    assert.equal(read(text.replace("25/Dec/2026", date)), null, date);
  assert.equal(read(text.replace(place.state, "Telangana")), null);
  assert.equal(read(text.replace("Brinjal", "Small Brinjal")), null);
  assert.equal(newestAge("Sweet Potato\t₹4,000\t2026-12-25", "Potato", now), null);
  assert.ok(read(text));
});

test("the quoted mandi row controls freshness even when the page has today's date", () => {
  const evidence = (answer: string, priceRow: string) =>
    priceScopeProblem("Brinjal price today", answer, [priceRow, "25 December 2026"], market, place.state, now);
  const honest = "On 24 December 2026 the modal price for brinjal was ₹1,200 per quintal.";
  assert.equal(evidence(honest, row), null);
  assert.ok(evidence("Today, 24 December 2026, the price is ₹1,200.", row));
  assert.ok(evidence(honest.replace("24 December", "25 December"), row));
  assert.ok(evidence(honest, row.replace("-24", "-01")));
  assert.ok(evidence(honest, row.replace("-24", "-26")));
  assert.ok(evidence(honest, row.split(" 2026")[0]!));
});

test("two states share the village name, so the caller decides before any price page opens", async () => {
  const twin = { ...place, state: "Telangana", district: "Medak" };
  for (const reply of ["Telangana", "Medak", "I am not sure", "(no answer)"]) {
    const asks: string[] = [],
      opened: string[] = [];
    const stop = new AbortController();
    const lookup = answerTask(
      {
        goal: "Price of tomato in Dommeru",
        words: "Dommeru tomato price",
        siteId: "mandis",
        search: "Dommeru",
        item: "Tomato",
        // Telugu is spoken in both states, so the language does not decide.
        home: ["Andhra Pradesh", "Telangana"],
      },
      {
        signal: stop.signal,
        ask: async (q) => {
          asks.push(q);
          return reply;
        },
        emit: () => {},
        confirm: async () => false,
      },
      {
        findPlaces: async () => [place, twin],
        findPrice: async (selected) => {
          opened.push(selected.state);
          stop.abort();
          return null;
        },
        routes: new Routes(null),
        navigator: { open: async () => assert.fail("no browser before caller confirmation") },
      },
    );
    if (["Telangana", "Medak"].includes(reply)) {
      await assert.rejects(lookup, { name: "AbortError" });
      assert.deepEqual(opened, ["Telangana"]);
    } else {
      assert.equal((await lookup).status, "failed");
      assert.deepEqual(opened, []);
    }
    assert.equal(asks.length, 1);
    assert.match(asks[0]!, /Which state.*Andhra Pradesh or Telangana/);
  }
});

test("the live state page is read with its menu and its rows by size", async () => {
  const live = [
    "Andhra Pradesh today's Vegetable Price | View History data",
    "Select Date: < 25/Dec/2026",
    "Vegetable Price Retail Price Units",
    "Onion Big ₹34 ₹37 - 44 1kg",
    "Brinjal ₹33 ₹36 - 43 1kg",
    "Brinjal (Big) ₹66 ₹73 - 86 1kg",
  ].join("\n");
  const found = statePriceAnswer("Brinjal", live, place.state, "Price of brinjal in Dommeru", now)!;
  assert.match(found.answer, /₹33 per kg.*₹36 to ₹43/);
  assert.deepEqual(found.quotes[0], "Andhra Pradesh today's Vegetable Price");
  const page = async (item: string, body: string) =>
    (await currentPricePage(place, item, async (url) => ({ text: url === state ? body : "" }), now, "price"))?.url;
  assert.equal(await page("Brinjal", live), state);
  assert.equal(await page("Onion", live), state, "only rows by size, so the page is read by the model");
  assert.equal(await page("Ginger", live), undefined);
  assert.equal(await page("Brinjal", live.replace("25/Dec", "12/Dec")), undefined);
  assert.equal(await page("Brinjal", live.replace("Andhra Pradesh", "Odisha")), undefined);
});

test("a partial crop match or mixed table never qualifies as the requested state quote", async () => {
  const table = (name: string) => text.replace("Brinjal", name);
  const select = (body: string) =>
    currentPricePage(place, "Potato", async () => ({ text: body }), now, "potato retail price");
  for (const name of ["Sweet Potato", "Potato (Sweet)", "Potato powder", "Potato Chips"]) {
    assert.equal(await select(table(name)), null, name);
    assert.equal(statePriceAnswer("Potato", table(name), place.state, "", now), null, name);
  }
  for (const name of ["Potato Big", "Potato (Big)", "Small Potato"]) {
    assert.equal((await select(table(name)))?.url, state, name);
    assert.equal(
      statePriceAnswer("Potato", table(name), place.state, "", now),
      null,
      "preserve the size in the spoken quote",
    );
  }
  for (const body of [
    table("Potato") + "\n24/Dec/2026",
    table("Potato") + "\nTelangana today's Vegetable Price",
    table("Potato").replace(quotes[2]!, ""),
  ]) {
    assert.equal(await select(body), null);
    assert.equal(statePriceAnswer("Potato", body, place.state, "", now), null);
  }
});

test("the caller's words decide which prices can answer a request, including mixed-language speech", async () => {
  const check = async (words: string, goal: string) => {
    const opened: string[] = [];
    const ready = await prepare(
      { goal, words, search: place.name, item: "Brinjal", siteId: "prices" },
      {
        ...answerDeps({ routes: new Routes(null) }),
        findPlaces: async () => [place],
        findPrice: (chosen, item, _open, _date, requested) =>
          currentPricePage(
            chosen,
            item,
            async (url) => {
              opened.push(url);
              return { text: url === state ? text : "" };
            },
            now,
            requested,
          ),
      },
    );
    return { opened, ready };
  };
  for (const words of ["मंडी में बैंगन का दाम", "వంకాయ మండీ ధర", "వంకాయ క్వింటాల్ ధర", "baingan ka thok bhav"]) {
    const { opened, ready } = await check(words, "Brinjal price in Dommeru");
    assert.equal(opened.length, 2, words);
    assert.ok(!opened.includes(state), words);
    assert.match(ready.goal, /mandi/);
  }
  for (const words of ["Brinjal retail price in Dommeru", "दुकान में बैंगन का दाम", "వంకాయ రిటైల్ ధర"]) {
    const { opened, ready } = await check(words, "Brinjal price in Dommeru mandi");
    assert.deepEqual(opened, [state], words);
    assert.match(ready.goal, /retail/);
  }
  for (const words of ["ok, brinjal price in Dommeru", "price near Dommeru mandir"]) {
    const { opened } = await check(words, "Brinjal price in Dommeru mandi");
    assert.ok(opened.includes(state), words);
  }
});
