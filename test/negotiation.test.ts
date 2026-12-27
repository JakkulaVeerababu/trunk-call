import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { Exchange } from "../src/exchange.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import { comparisonDraft } from "../src/operator/market-turn.ts";
import { compareMarkets, QUOTE_LIFE_MS } from "../src/operator/markets.ts";
import { negotiate, tradeContext } from "../src/operator/negotiation.ts";
import { comparisonNumbers, Negotiator } from "../src/operator/negotiation-turn.ts";
import { advantageCondition, evaluateOffer } from "../src/operator/offer.ts";
import { offerAnswer } from "../src/operator/offer-words.ts";
import { PhoneDesk } from "../src/phone.ts";
import { PrivateTasks } from "../src/private-tasks.ts";
import { Keeper } from "../src/watch.ts";
import { inIndia, isoDay } from "../src/when.ts";
import { WHOLE } from "./pace.ts";

const sample = { quantityKg: 500, marketPerKg: 34, pickupPerKg: 29, commissionPct: 2, transport: 1400, minimum: 500 };
const buyer = { perKg: 29, deductions: 0 };
const request =
  "Compare net proceeds for 500 kg of Tomato at Madanapalle, Annamayya, Andhra Pradesh (₹600 per trip, 0% commission) and Chittoor, Chittoor, Andhra Pradesh (₹1400 per trip, 2% commission). Use comparable mandi prices.";
const comparison = comparisonDraft(request)!;
const today = inIndia("2026-12-27", "09:00")!;
const mobile = "+919876543210";

function market(at: number) {
  const open = async () => {
    let url = "";
    return {
      async openUntil(address: string) {
        url = address;
        const name = url.endsWith("/chittoor") ? "Chittoor" : "Madanapalle";
        const price = name === "Chittoor" ? "3,400" : "2,800";
        return [
          name + " Mandi Bhav Today",
          "Quoted in ₹/quintal (100 kg).",
          "Commodity\tVariety / Grade\tMin\tMax\tModal\tDate",
          ["Tomato", "Red", "₹2,000", "₹4,000", "₹" + price, isoDay(at)].join("\t"),
        ].join("\n");
      },
      observe: async () => ({ url, title: "", screenshot: "" }),
      close: async () => {},
    } as unknown as OperatorBrowser;
  };
  const load = () =>
    compareMarkets(
      comparison,
      {
        signal: new AbortController().signal,
        emit() {},
        ask: async () => "",
        confirm: async () => false,
      },
      { navigator: { open } },
      new Date(at),
    );
  return { open, load };
}

test("negotiation finds the inclusive fare and price boundaries using the same rounded ledger", () => {
  assert.deepEqual(negotiate(sample), {
    marketNet: 15260,
    pickupNet: 14500,
    gain: 760,
    maximumFare: 1660,
    breakEvenFare: 2160,
    minimumMarketPerKg: 33.47,
    minimumPickupPerKg: 30.52,
  });
  assert.equal(negotiate({ ...sample, transport: 2200 })?.gain, -40);
  assert.equal(negotiate({ ...sample, quantityKg: 300 })?.gain, -104);
  assert.equal(negotiate({ ...sample, deductions: 150 })?.minimumPickupPerKg, 30.82);
  assert.equal(negotiate({ ...sample, spoilagePct: 100 })?.minimumMarketPerKg, null);
  assert.equal(negotiate({ ...sample, commissionPct: 100 })?.breakEvenFare, null);
  assert.equal(negotiate({ ...sample, minimum: 2160 })?.maximumFare, 0);
  assert.equal(negotiate({ ...sample, minimum: 2160.01 })?.maximumFare, null);
  for (const patch of [
    { quantityKg: 0 },
    { quantityKg: 0.0009 },
    { marketPerKg: 12.34567 },
    { spoilagePct: 150 },
    { pickupPerKg: 29.008 },
    { deductions: 14501 },
    { minimum: NaN },
    { commissionPct: -1 },
    { transport: Infinity },
  ])
    assert.equal(negotiate({ ...sample, ...patch }), null);
  for (const quantityKg of [0.005, 0.391, 9.808, 14, 356.282, 500.001, 900000]) {
    const args = {
      ...sample,
      quantityKg,
      minimum: 0.05,
      marketPerKg: 36.4999,
      spoilagePct: 12.72,
      commissionPct: 3.19,
      transport: 0.13,
    };
    const deal = negotiate(args)!;
    const min = deal.minimumMarketPerKg!;
    assert.ok(negotiate({ ...args, marketPerKg: min })!.gain >= args.minimum);
    assert.ok(negotiate({ ...args, marketPerKg: Math.round(min * 100 - 1) / 100 })!.gain < args.minimum);
  }
});

test("what-if changes carry across languages, keep the original quote and reset together", async () => {
  const book = (await market(today).load()).book!;
  const original = structuredClone(book);
  const trade = new Negotiator();
  trade.open(tradeContext(book, buyer, "Chittoor", 500));
  const ask = (q: string, language = "en") => trade.reply(q, language, today)!;
  assert.match(ask("How much can I pay the truck driver?"), /2,160.*500.*1,660/);
  assert.match(ask("What should I ask the buyer?"), /30\.52/);
  assert.match(ask("What if the driver asks for ₹2,200?"), /Pickup leads by ₹40.*₹540/);
  assert.match(ask("కిరాయి ౧౪౦౦ అయితే?", "te"), /కిరాయి ₹1,400.*760/);
  assert.match(ask("अगर सिर्फ ३०० किलो हो तो?", "hi"), /300 किलो.*1,400.*104/);
  assert.match(ask("Plan B"), /Chittoor ₹8,596.*Madanapalle ₹7,800/);
  assert.match(ask("పికప్ ధర కిలోకు ₹30 అయితే?", "te"), /300.*₹30.*9,000/);
  assert.match(ask("What if 5% of my tomatoes spoil?"), /8,096\.2.*903\.8/);
  assert.match(ask("లక్ష్యం 800 అయితే", "te") ?? "", /1,703\.8/);
  assert.match(ask("Reset estimate"), /500 kg.*760/);
  assert.match(ask("Market price drops to ₹32/kg"), /Pickup leads by ₹220/);
  assert.match(ask("Commission is 0%"), /Chittoor leads by ₹100/);
  assert.match(ask("किराया २२००", "hi"), /पिकअप आगे ₹700/);
  assert.match(ask("Deductions 900"), /Chittoor leads by ₹200/);
  assert.match(ask("I need ₹200 extra"), /Chittoor leads by ₹200(?!.*short)/i);
  assert.match(ask("What if transport is 800 and 400 kg?"), /Nothing changed/);
  assert.match(ask("Transport 1,00"), /Nothing changed/);
  assert.match(ask("What if pickup is 0"), /Nothing changed/);
  assert.match(ask("Repeat the comparison"), /Chittoor leads by ₹200/);
  assert.equal(
    trade.reply("Call me tomorrow before 10 AM if Chittoor beats pickup by at least ₹500.", "en", today),
    null,
  );
  assert.equal(trade.reply("Change my load to 300 kg", "en", today), null);
  assert.deepEqual(book, original);
});

async function scenario() {
  const book = (await market(today).load()).book!;
  const trade = new Negotiator();
  trade.open(tradeContext(book, buyer, "Chittoor", 500));
  const ask = (words: string, lang = "en") => trade.reply(words, lang, today) ?? "";
  return { trade, book, ask };
}

test("Plan B ranks available choices only, distinguishes cancellations and clarifies an ambiguous reply", async () => {
  const { ask, trade } = await scenario();
  ask("Fare 2200");
  assert.match(ask("Plan B"), /Pickup ₹14,500.*Chittoor ₹14,460.*Madanapalle ₹13,400.*Pickup leads by ₹40/);
  assert.match(ask("What if the buyer backs out?"), /Chittoor ₹14,460.*Madanapalle ₹13,400.*Chittoor leads by ₹1,060/);
  assert.doesNotMatch(ask("No buyer"), /pickup|14,500/i);
  assert.match(ask("What if the truck doesn’t come?"), /farm pickup.*₹29.*14,500/);
  assert.doesNotMatch(ask("The driver cancelled"), /Madanapalle|Chittoor/);
  assert.match(ask("What if both fall through?"), /Neither option/);
  assert.match(ask("What if they cancel?"), /buyer.*truck.*both/);
  assert.match(ask("The buyer"), /Chittoor leads by ₹1,060/);
  assert.equal(ask("The buyer"), "");
  assert.match(ask("లారీ రాకపోతే?"), /పికప్.*14,500/);
  assert.match(ask("अगर खरीदार मना कर दे तो?"), /Chittoor.*1,060/);
  assert.match(ask("రాకపోతే?"), /లారీ/);
  assert.match(ask("दोनों"), /दोनों विकल्प/);
  ask("Fare 2160");
  assert.match(ask("Plan B"), /tie/);
  ask("Fare 3500");
  assert.match(ask("What if the buyer says no?"), /Madanapalle ₹13,400.*Chittoor ₹13,160.*Madanapalle leads by ₹240/);
  assert.match(ask("What if they cancel?"), /buyer.*truck/);
  assert.match(trade.reply("Truck", "en", today + QUOTE_LIFE_MS + 1)!, /Compare today's markets/);
  assert.equal(ask("Truck"), "");
});

test("buyer preparation never undercuts a confirmed bid and warns when all trips lose money", async () => {
  const { ask, book } = await scenario();
  assert.match(
    ask("What should I say to the buyer?"),
    /500 kg.*Tomato.*grade Red.*₹30.52.*deductions of ₹0.*When will you pay/,
  );
  assert.match(ask("What should I tell the truck driver?"), /500 kg.*Chittoor.*₹1,400.*tolls/);
  ask("Fare 2200");
  assert.match(ask("What should I ask the buyer?"), /Pickup leads by ₹40.*at least ₹29 per kg/);
  assert.doesNotMatch(ask("Buyer script"), /28.92/);
  assert.match(ask("Driver script"), /₹1,660/);
  assert.match(ask("వ్యాపారికి ఏం చెప్పాలి?"), /మొత్తం 500.*₹29.*కోతలు/);
  assert.match(ask("ड्राइवर से क्या कहूँ?"), /500 किलो.*1,660/);
  ask("Pickup 25");
  ask("Fare 3500");
  assert.match(ask("Buyer script"), /₹29 per kg/);
  ask("Reset estimate");
  ask("What if I sell 10 kg?");
  assert.match(ask("What should I ask the buyer?"), /loses ₹320.*at least ₹29 per kg/);
  assert.match(ask("What if the buyer backs out?"), /All trips lose money.*Madanapalle loses ₹320/);
  assert.match(ask("What should I say to the driver?"), /Even free transport/);
  assert.match(ask("Is the trip worth it?"), /Chittoor loss ₹1,066.8/);
  book.request.quantityKg = 10;
  const adverse = offerAnswer(evaluateOffer(book, buyer, today)!);
  assert.match(adverse.en, /loses ₹320.*Keep the existing offer/);
  assert.match(adverse.te, /నష్టం.*తగ్గించాల్సిన/);
  assert.match(adverse.hi, /नुकसान.*घटाने/);
  assert.doesNotMatch(adverse.en, /₹0 per kg/);
  book.request.quantityKg = 500;
  const tie = offerAnswer(evaluateOffer(book, { perKg: 30.52, deductions: 0 }, today)!);
  assert.match(tie.en, /equal.*Keep the existing offer/);
});

test("spoken corrections accept only the stated field and reject a stale readback or conflicting amounts", async () => {
  const { ask, book, trade } = await scenario();
  const before = structuredClone(book);
  assert.match(ask("No, the fare is ₹2,200, not ₹1,400."), /Pickup leads by ₹40/);
  assert.match(ask("కాదు, లారీ కిరాయి ౨,౨౦౦ కాదు ౧,౪౦౦"), /కిరాయి ₹1,400.*760/);
  assert.match(ask("नहीं, truck का किराया १,४०० नहीं २,२०० कर दो।"), /किराया ₹2,200.*₹40/);
  assert.match(ask("కాదు, truck కిరాయి 1400 అనుకోండి"), /కిరాయి ₹1,400.*760/);
  assert.match(ask("Driver २२०० माँगे तो?"), /किराया ₹2,200.*₹40/);
  assert.match(ask("Actually, fare 1500, not 2100."), /doesn't match.*Nothing changed/);
  assert.match(ask("Repeat estimate"), /fare ₹2,200/);
  assert.match(ask("కాదు, లోడ్ ౩౦౦ kg మాత్రమే"), /300 కిలోలు.*904/);
  assert.match(ask("नहीं, load को ५०० kg कर दो"), /500 किलो/);
  assert.match(ask("పికప్ kg-కు ₹30 అయితే"), /పికప్ ₹30/);
  assert.match(ask("Actually, commission is 3%"), /Commission 3%/);
  assert.match(ask("What if 7 percent spoil?"), /Spoilage 7%/);
  assert.match(ask("Actually fare 100 and 300 kg"), /Nothing changed/);
  assert.match(ask("What if commission is -2%?"), /Nothing changed/);
  assert.match(ask("Repeat estimate"), /500 kg, fare ₹2,200/);
  assert.equal(ask("Call me tomorrow before 10 AM if Chittoor beats pickup by at least ₹500."), "");
  assert.deepEqual(book, before);
  for (const words of ["Buyer script", "Plan B", "Truck cancelled", "కాదు, కిరాయి 2200"]) {
    const expired = trade.reply(words, "en", today + QUOTE_LIFE_MS + 1)!;
    assert.ok(expired && !/₹|kg|Chittoor/.test(expired));
  }
});

test("a short numbers-only reading keeps each amount labelled, pauses between values, and expires with its evidence", async () => {
  const { ask, trade } = await scenario();
  assert.equal(new Negotiator().reply("Just the numbers", "en", today), null);
  assert.equal(
    ask("Just the numbers"),
    "Estimate. 500 kg. Fare ₹1,400. Chittoor ₹15,260. Pickup ₹14,500. Chittoor leads by ₹760.",
  );
  ask("Fare 2200");
  assert.match(
    ask("Repeat the numbers slowly"),
    /What-if only\. 500 kg\. Fare ₹2,200\. Chittoor ₹14,460\. Pickup ₹14,500\. Pickup leads by ₹40\./,
  );
  for (const q of ["అంకెలు మాత్రమే", "లెక్క నెమ్మదిగా చెప్పు", "నంబర్లు మెల్లగా చెప్పండి"])
    assert.match(ask(q), /500 కిలోలు\. కిరాయి ₹2,200\. Chittoor ₹14,460\. పికప్ ₹14,500\./);
  for (const q of ["सिर्फ़ आँकड़े", "हिसाब धीरे बोलो", "सिर्फ नंबर बताओ"])
    assert.match(ask(q), /500 किलो। किराया ₹2,200। Chittoor ₹14,460। पिकअप ₹14,500।/);
  assert.match(trade.reply("Just the numbers", "en", today + QUOTE_LIFE_MS + 1)!, /Compare today's markets/);
});

test("a bare market comparison repeats labelled nets only for fresh, matching same-day quotes", async () => {
  const book = (await market(today).load()).book!;
  const ask = (at = today) => comparisonNumbers("Just the numbers", "en", book, at)!;
  assert.equal(ask(), "500 kg. Chittoor estimated net ₹15,260. Madanapalle estimated net ₹13,400.");
  assert.equal(comparisonNumbers("Compare another market", "te", book, today), null);
  assert.match(comparisonNumbers("అంకెలు మాత్రమే", "en", book, today)!, /500 కిలోలు\. Chittoor నికర అంచనా ₹15,260\./);
  assert.match(comparisonNumbers("हिसाब धीरे बोलो", "en", book, today)!, /500 किलो। Chittoor शुद्ध अनुमान ₹15,260।/);
  for (const at of [today - 1, today + QUOTE_LIFE_MS + 1]) assert.match(ask(at), /fresh prices/);
  const midnight = inIndia("2026-12-28", "00:00")!;
  const previous = (await market(midnight - 30_000).load()).book!;
  assert.match(comparisonNumbers("Just the numbers", "en", previous, midnight)!, /fresh prices/);
  assert.doesNotMatch(comparisonNumbers("సంఖ్యలు మాత్రమే", "te", undefined, today)!, /₹|kg|pickup/i);
  book.request.quantityKg = 10;
  assert.match(ask(), /Madanapalle loss ₹320\. Chittoor loss ₹1,066\.8/);
  book.offers[0]!.modal++;
  assert.match(ask(), /fresh prices/);
});

test("the caller can request a short reading before confirming pickup without starting a new lookup", async (t) => {
  const events: CallEvent[] = [];
  let reads = 0;
  const source = market(Date.now());
  const call = new Call(
    languageById("en"),
    (e) => events.push(e),
    {
      open: async () => {
        reads++;
        return source.open();
      },
    },
    undefined,
    { silent: true },
  );
  t.after(() => call.end("done", false));
  const network = t.mock.method(globalThis, "fetch", async () =>
    assert.fail("No network for reading back a comparison"),
  );
  const ask = async (words: string) => {
    call.delivered();
    call.heard(words, false);
    await tick();
    return events.filter((e) => e.type === "operator").at(-1)?.text ?? "";
  };
  assert.match(await ask("Just the numbers"), /Compare two markets first/);
  assert.equal(reads, 0);
  await ask(request);
  assert.equal(reads, 2);
  assert.match(
    await ask("Repeat the numbers slowly"),
    /500 kg\. Chittoor estimated net ₹15,260\. Madanapalle estimated net ₹13,400\./,
  );
  assert.match(await ask("అంకెలు మాత్రమే"), /నికర అంచనా ₹15,260/);
  assert.match(await ask("सिर्फ नंबर बताओ"), /शुद्ध अनुमान ₹13,400/);
  const later = Date.now() + QUOTE_LIFE_MS + 1;
  t.mock.method(Date, "now", () => later);
  assert.match(await ask("Just the numbers"), /fresh prices/);
  assert.equal(reads, 2);
  assert.equal(network.mock.callCount(), 0);
  assert.equal(call.meter.rupees, 0);
});

test("stale, mismatched and missing evidence cannot produce a recommendation", async () => {
  const book = (await market(today).load()).book!;
  const trade = new Negotiator();
  const reject = (at = today) => assert.match(trade.reply("maximum fare", "en", at)!, /Compare today's markets/);
  reject();
  trade.open(tradeContext(book, buyer, "Elsewhere"));
  reject();
  trade.open(tradeContext(book, buyer, "Chittoor"));
  reject(today - 1);
  reject(today + QUOTE_LIFE_MS + 1);
  book.offers[0]!.modal++;
  reject();
});

test("web caller can switch languages and correct a scenario without buying, saving or editing a confirmed alert", async (t) => {
  const keeper = new Keeper({ file: null });
  await keeper.loaded;
  const owner = { kind: "browser" as const, id: "browser-me" };
  const events: CallEvent[] = [];
  const call = new Call(languageById("en"), (e) => events.push(e), { open: market(Date.now()).open }, undefined, {
    silent: true,
    owner,
    keeper,
  });
  t.after(() => call.end("done", false));
  const network = t.mock.method(globalThis, "fetch", async () => assert.fail("Unexpected network access"));
  const send = async (words: string) => {
    call.delivered();
    call.heard(words, false);
    await tick();
    return events.filter((e) => e.type === "operator").at(-1)?.text ?? "";
  };
  await send(request);
  await send("Compare pickup at ₹29 per kg with ₹0 deductions.");
  await send("Yes");
  assert.match(await send("What if I sell only 300 kg?"), /Pickup leads by ₹104/);
  assert.match(await send("Just the numbers"), /300 kg\. Fare ₹1,400\..*₹104/);
  await send("Switch to Telugu");
  assert.match(await send("కిరాయి 1000 అయితే"), /300 కిలోలు.*296/);
  await send("Switch to Hindi");
  assert.match(await send("कितना माँगूँ"), /29\.99/);
  await send("English");
  await send("Call me tomorrow before 10 AM if Chittoor beats pickup by at least ₹500.");
  assert.equal(keeper.of(owner).length, 0);
  assert.ok(call.waitingForCaller());
  await send("Yes");
  assert.match(await send("Maximum fare?"), /1,660/);
  await send("What if transport is 2500?");
  assert.equal(keeper.of(owner).length, 1);
  assert.deepEqual(keeper.of(owner)[0]!.comparison, comparison);
  assert.equal(call.meter.rupees, 0);
  assert.equal(network.mock.callCount(), 0);
  assert.equal(events.filter((e) => e.type === "problem").length, 0);
});

test("browser callback and real handset transport with simulated dialer each get an isolated fresh scenario", async (t) => {
  const book = (await market(Date.now()).load()).book!;
  const trade = tradeContext(book, buyer, "Chittoor", 500)!;
  const news = { trade, spoken: "A verified report.", english: "A verified report." };
  const network = t.mock.method(globalThis, "fetch", async () => assert.fail("Unexpected network access"));
  const events: CallEvent[] = [];
  const web = new Call(languageById("en"), (e) => events.push(e), {}, undefined, {
    silent: true,
    opening: { ...news, background: news.english },
  });
  web.start();
  t.after(() => web.end("done", false));
  web.heard("What if the fare is ₹2200?", false);
  await tick();
  assert.match(events.filter((e) => e.type === "operator").at(-1)!.text, /Pickup leads by ₹40/);
  assert.doesNotMatch(JSON.stringify(events), /trade|marketPerKg|commissionPct|offers/);
  const exchange = new Exchange(null, async () => true);
  await exchange.keeper.loaded;
  const owner = { kind: "phone" as const, id: mobile };
  const saved = exchange.keeper.add({ kind: "reminder", owner, about: "test", language: "en" })!;
  Object.assign(saved, { news, state: "ringing", rings: 1 });
  assert.ok(await exchange.dial(owner, "en", news.spoken, saved));
  assert.equal(exchange.newsToldTo({ ...owner, id: "+919876543211" }), undefined);
  let active: Call | undefined;
  const desk = new PhoneDesk(
    exchange,
    1,
    (language, emit, ex, who, show) =>
      (active = new Call(language, emit, {}, undefined, { owner: who, keeper: ex.keeper, silent: true, show })),
  );
  desk.pace = WHOLE;
  t.after(() => active?.end("done", false));
  const say = async (words: string) =>
    (await desk.turn({ words, language: "English", interaction_id: "negotiation", caller: mobile })).say;
  assert.match(await say("Is the trip worth it?"), /Chittoor leads by ₹760/);
  assert.match(await say("अगर किराया 2200 हो तो"), /पिकअप आगे ₹40/);
  assert.match(await say("किराया २२०० नहीं १४००"), /पिकअप.*760/);
  assert.match(await say("డ్రైవర్ కి ఏం చెప్పాలి?"), /500 కిలోలు.*₹1,400/);
  assert.match(await say("లారీ రాకపోతే?"), /పికప్.*14,500/);
  assert.match(await say("What if they cancel?"), /buyer.*truck/);
  assert.match(await say("Buyer"), /Chittoor leads by ₹1,860/);
  assert.match(await say("గరిష్ట కిరాయి ఎంత"), /1,660/);
  assert.equal(network.mock.callCount(), 0);
});

test("a saved private alert can be replayed and negotiated only within that same code session", async () => {
  let clock = today;
  const now = () => clock;
  const keeper = new Keeper({
    file: null,
    now,
    afford: () => true,
    ring: async () => true,
    compare: () => market(clock).load(),
    words: async () => assert.fail("No remote words"),
  });
  await keeper.loaded;
  const manager = new PrivateTasks("test-operator-local-simulation", now);
  const issued = manager.issue("start", mobile, "en", keeper)!;
  const code = issued.say.match(/\d(?:, \d){7}/)![0].replace(/\D/g, "");
  const condition = advantageCondition(
    (await market(today).load()).book!,
    { target: "Chittoor", baseline: "pickup", minimum: 500, date: isoDay(today), before: "10:00" },
    buyer,
    today,
  )!;
  const job = keeper.add({
    kind: "condition",
    condition,
    owner: issued.owner,
    language: "en",
    comparison,
    about: "market",
    task: { goal: "sale", siteId: "mandis" },
  })!;
  clock += 9000;
  await keeper.tick();
  await keeper.settled();
  assert.ok(job.news?.trade);
  assert.equal(job.state, "ringing");
  const say = async (words: string, id = "private") => (await manager.turn(id, mobile, words, "en", keeper)).say;
  assert.match(await say("my tasks"), /eight-digit/);
  assert.doesNotMatch(await say("Maximum fare", "other"), /1,660/);
  await say(code);
  assert.match(await say("Replay 1"), /Saved update/);
  assert.match(await say("Maximum fare"), /1,660/);
  assert.match(await say("Switch to Hindi"), /हिंदी/);
  assert.match(await say("What if transport is 2200?"), /पिकअप आगे ₹40/);
  assert.match(await say("Buyer script"), /₹29 प्रति किलो/);
  assert.match(await say("Just the numbers"), /किराया ₹2,200।/);
  clock += 2 * 60_000;
  assert.doesNotMatch(await say("Maximum fare"), /1,660/);
  assert.equal(job.rings, 1);
});
