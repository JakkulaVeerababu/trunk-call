import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { Exchange } from "../src/exchange.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import { advantageDraft, comparisonDraft, confirmedAlert, pickupDraft } from "../src/operator/market-turn.ts";
import { compareMarkets, QUOTE_LIFE_MS } from "../src/operator/markets.ts";
import { advantageAlert, advantageCondition, evaluateOffer, pickupValue, validPickup } from "../src/operator/offer.ts";
import { offerAnswer, offerQuestion } from "../src/operator/offer-words.ts";
import { PhoneDesk } from "../src/phone.ts";
import { Keeper, type Owner, type Watch } from "../src/watch.ts";
import { inIndia, isoDay } from "../src/when.ts";
import { WHOLE } from "./pace.ts";

const today = "2026-12-26",
  now = inIndia(today, "09:05")!;
const tomorrow = "2026-12-27",
  opening = inIndia(tomorrow, "07:00")!;
const draft =
  "Compare net proceeds for 500 kg of Tomato at Madanapalle, Annamayya, Andhra Pradesh (₹600 per trip, 0% commission) and Chittoor, Chittoor, Andhra Pradesh (₹1400 per trip, 2% commission). Use comparable mandi prices.";
const comparison = comparisonDraft(draft)!;
const buyer = { perKg: 29, deductions: 0 };
const prompt = "Compare pickup at ₹29 per kg with ₹0 deductions.";
const watch = "Call me tomorrow before 10 AM if Chittoor beats pickup by at least ₹500.";
const options = advantageDraft(watch, now)!;
const owner: Owner = { kind: "phone", id: "test-only" };

function source(at = now, rate = "3,300", grade = "Red", day = isoDay(at)) {
  const open = async () => {
    let url = "";
    return {
      async openUntil(address: string) {
        url = address;
        const location = url.endsWith("/chittoor") ? "Chittoor" : "Madanapalle";
        const price = location === "Chittoor" ? rate : "2,800";
        return [
          location + " Mandi Bhav Today",
          "Quoted in ₹/quintal (100 kg).",
          "Commodity\tVariety / Grade\tMin\tMax\tModal\tDate",
          ["Tomato", grade, "₹2,000", "₹4,000", "₹" + price, day].join("\t"),
        ].join("\n");
      },
      observe: async () => ({ url, title: "", screenshot: "" }),
      close: async () => {},
    } as unknown as OperatorBrowser;
  };
  return {
    open,
    load: () =>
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
      ),
  };
}

test("negotiation price rounds up to the first paisa matching net proceeds, including weights in grams", () => {
  assert.deepEqual(pickupValue(500, buyer, 1477000), { net: 1450000, target: 2954, gap: 27000 });
  assert.equal(pickupValue(500, { ...buyer, deductions: 100 }, 1477000)?.target, 2974);
  assert.equal(pickupValue(500, buyer, 1340000)?.gap, -110000);
  assert.equal(pickupValue(500, buyer, -1)?.target, 0);
  assert.equal(pickupValue(500, { ...buyer, deductions: 14501 }, 0), null);
  for (const args of [
    {},
    { perKg: 29 },
    { ...buyer, perKg: 9.999 },
    { ...buyer, perKg: Infinity },
    { ...buyer, deductions: -1 },
    { ...buyer, perKg: 0 },
    { ...buyer, quantity: 99 },
  ])
    assert.ok(!validPickup(args));
  for (const grams of [1, 3, 500, 1200, 12002, 500003]) {
    for (const targetNet of [1, 23, 1200, 74691]) {
      const { target } = pickupValue(grams / 1000, buyer, targetNet)!;
      assert.ok(Math.round((target * grams) / 1000) >= targetNet);
      assert.ok(Math.round(((target - 1) * grams) / 1000) < targetNet);
    }
  }
});

test("Saaras codemix keeps the Telugu per-kilo unit and both amounts", () => {
  const heard = "Pickup ధర kg-కు ₹29, మొత్తం కోతలు ₹0. పోల్చండి.";
  for (const unit of ["kg-కు", "KG కి", "kg‑కు", "కేజీకి", "కేజి కు"]) {
    const words = heard.replace("kg-కు", unit);
    assert.deepEqual(pickupDraft(words), buyer);
    assert.deepEqual(pickupDraft(words.replace("₹29", "₹ 29.55").replace("₹0", "₹ 50")), {
      perKg: 29.55,
      deductions: 50,
    });
  }
  assert.equal(pickupDraft(heard.replace("kg-కు", "quintal-కు")), null);
  assert.equal(pickupDraft(heard.replace("మొత్తం కోతలు ₹0.", "")), null);
  assert.equal(pickupDraft(heard + " cancel"), null);
});

test("Telugu, Hindi and English offers preserve explicit terms, direction and IST date", () => {
  for (const text of [
    prompt,
    "A trader offered ₹29/kg with no deductions.",
    "పికప్ ధర కిలోకు ₹౨౯, మొత్తం కోతలు ₹౦. పోల్చండి.",
    "पिकअप भाव ₹२९ प्रति किलो, कुल कटौती ₹०। तुलना करें।",
    "pickup rate కిలోకి 29 రూపాయలు deductions 0 compare చేయండి",
    "pickup rate kilo ki 29 rupees deductions 0 compare cheyandi",
  ])
    assert.deepEqual(pickupDraft(text), buyer);
  assert.equal(pickupDraft("Compare pickup at ₹29 per kg."), null);
  assert.equal(pickupDraft(prompt + " And tell everyone."), null);
  for (const text of [
    watch,
    "రేపు ఉదయం 10 గంటల ముందు పికప్ కంటే చిత్తూరులో కనీసం ₹500 ఎక్కువ వస్తే కాల్ చేయండి.",
    "कल सुबह 10 बजे से पहले पिकअप से चित्तूर में कम से कम ₹500 ज़्यादा मिले तो कॉल करें।",
    "repu morning 10 lopu pickup kante Chittoor lo at least 500 rupees ekkuva vaste call cheyandi",
    "Tomorrow, before 10 AM, call me only if travelling to Chittoor will earn me at least ₹500 more than selling locally.",
    "రేపు morning 10 లోపు pickup కంటే Chittoorలో కనీసం 500 రూపాయలు ఎక్కువ వస్తే call చేయండి",
  ])
    assert.deepEqual(advantageDraft(text, now), {
      target: "Chittoor",
      baseline: "pickup",
      minimum: 500,
      date: tomorrow,
      before: "10:00",
    });
  assert.equal(advantageDraft(watch.replace("AM", ""), now), null);
  assert.equal(advantageDraft(watch.replace("10 AM", "12:05 PM"), now)?.before, "12:05");
  assert.equal(advantageDraft(watch.replace("10 AM", "1:25 PM"), now)?.before, "13:25");
  assert.equal(advantageDraft(watch, inIndia(today, "23:59")!)?.date, tomorrow);
  assert.equal(advantageDraft(watch.replace("at least", "less than"), now), null);
});

test("only same-day evidence, matching grade and a confirmed price can trigger an inclusive advantage alert", async () => {
  const result = await source().load(),
    book = result.book!;
  const deal = evaluateOffer(book, buyer, now)!;
  assert.equal(deal.target, 2954);
  assert.match(offerAnswer(deal).te, /29.54/);
  assert.equal(evaluateOffer(book, buyer, now + QUOTE_LIFE_MS + 1), null);
  assert.equal(evaluateOffer((await source(now, "3,300", "Red", "2026-12-25").load()).book!, buyer, now), null);
  assert.equal(advantageCondition(book, options, undefined, now), null);
  for (const patch of [
    { date: today, before: "08:00" },
    { date: "2026-12-28" },
    { before: "06:00" },
    { before: "21:01" },
    { minimum: 0 },
    { minimum: 5.009 },
    { target: "Other" },
    { baseline: "Chittoor" },
    { baseline: "Other" },
  ])
    assert.equal(advantageCondition(book, { ...options, ...patch }, buyer, now), null);
  const c = advantageCondition(book, options, buyer, now)!;
  const prompt = offerQuestion(book, buyer, c, false);
  for (const language of [prompt.en, prompt.hi, prompt.te]) {
    for (const detail of ["500", "Red", "29", "600", "1400", "2%", tomorrow, "10:00"])
      assert.ok(language.includes(detail));
  }
  const check = (observation: typeof result, at = opening) => advantageAlert(comparison, c, observation, at).met;
  assert.equal(check(result, now), false);
  assert.equal(check(await source(opening).load()), false);
  const rise = await source(opening, "3,400").load();
  assert.equal(check(rise), true);
  assert.equal(check(rise, c.deadline), false);
  assert.equal(check(await source(opening, "3,400", "Green").load()), false);
  assert.equal(check(await source(opening, "3,400", "Red", today).load()), false);
  assert.equal(check(rise, opening + QUOTE_LIFE_MS + 1), false);
  const fake = structuredClone(rise);
  fake.book!.offers[1]!.modal += 1;
  assert.equal(check(fake), false);
  const named = advantageCondition(book, { ...options, baseline: "Madanapalle", minimum: 1370 }, undefined, now)!;
  assert.equal(advantageAlert(comparison, named, await source(opening).load(), opening).met, true);
  assert.equal(
    advantageAlert({ ...comparison, quantityKg: 100 }, named, await source(opening).load(), opening).met,
    false,
  );
});

test("a phone alert waits until the agreed morning, rechecks and reserves just one phone attempt", async () => {
  let at = now,
    checks = 0,
    rings = 0;
  const c = advantageCondition((await source().load()).book!, options, buyer, now)!;
  const request = {
    owner,
    kind: "condition" as const,
    language: "te",
    about: "margin",
    comparison,
    condition: c,
    task: { goal: "margin", siteId: "mandis" },
  };
  const keeper = new Keeper({
    file: null,
    now: () => at,
    afford: () => true,
    compare: async () => source(at, ++checks === 1 ? "3,300" : "3,400").load(),
    words: async () => assert.fail("Telugu amounts should stay local"),
    met: async () => assert.fail("must compare verified evidence"),
    ring: async (w: Watch) => {
      rings++;
      assert.equal(w.nextAt, c.deadline);
      assert.match(w.news!.spoken, /760/);
      return true;
    },
  });
  await keeper.loaded;
  const job = keeper.add(request)!;
  assert.equal(keeper.add(request), null);
  const advance = async (time: number) => {
    at = time;
    await keeper.tick();
    await keeper.settled();
  };
  await advance(opening - 1);
  assert.equal(checks, 0);
  await advance(opening);
  assert.equal(checks, 1);
  assert.equal(rings, 0);
  await advance(opening + 30 * 60000);
  assert.equal(rings, 1);
  assert.match(job.news!.english, /₹760/);
  assert.match(job.news!.spoken, /760/);
  await advance(opening + 60 * 60000);
  assert.equal(rings, 1);
  await advance(c.deadline);
  assert.equal(job.state, "ended");
  assert.equal(keeper.pickUp(job.id, owner), null);
});

test("private caller can decline a sale estimate or monitoring separately, then consent to one deadline", async (t) => {
  const keeper = new Keeper({ file: null });
  await keeper.loaded;
  const events: CallEvent[] = [];
  const call = new Call(languageById("en"), (e) => events.push(e), { open: source(Date.now()).open }, undefined, {
    silent: true,
    owner,
    keeper,
  });
  t.after(() => call.end("done", false));
  t.mock.method(globalThis, "fetch", async () => assert.fail("Unexpected network access"));
  const send = async (words: string) => {
    call.delivered();
    call.heard(words, false);
    await tick();
  };
  const said = () => events.filter((e) => e.type === "operator").at(-1)!.text;
  await send(draft);
  await send(prompt);
  assert.ok(call.waitingForCaller());
  assert.match(said(), /500 kg.*Red.*600.*1400.*₹29.*₹0/);
  await send("Yes but change the weight");
  assert.match(said(), /Cancelled/);
  await send(watch);
  assert.ok(!call.waitingForCaller());
  await send(prompt);
  await send("Yes");
  assert.match(said(), /₹14,500.*₹14,770.*₹270.*₹29.54/);
  assert.equal(keeper.of(owner).length, 0);
  await send(watch);
  assert.match(said(), /one call.*Chittoor.*pickup.*₹500.*10:00/);
  await send("No");
  assert.equal(keeper.of(owner).length, 0);
  await send(watch);
  await send("Yes");
  assert.equal(keeper.of(owner).length, 1);
  assert.equal(keeper.of(owner)[0]!.condition?.test, "advantage");
  await send("Change my load to 600 kg.");
  await send(watch);
  assert.ok(!call.waitingForCaller());
  assert.equal(keeper.of(owner).length, 1);
  assert.equal(call.meter.rupees, 0);
  assert.equal(events.filter((e) => e.type === "problem").length, 0);
});

test("simulated phone transport preserves Telugu dialogue and asks again before one price alert", async (t) => {
  const exchange = new Exchange(null, async () => assert.fail("No phone network"));
  await exchange.keeper.loaded;
  let active: Call | undefined;
  const desk = new PhoneDesk(exchange, 1, (language, emit, network, who, show) => {
    active = new Call(language, emit, { open: source(Date.now()).open }, undefined, {
      owner: who,
      keeper: network.keeper,
      show,
      silent: true,
      requireCallbackConsent: true,
    });
    return active;
  });
  desk.pace = WHOLE;
  t.after(() => active?.end("done", false));
  let requests = 0;
  t.mock.method(globalThis, "fetch", async () => {
    requests++;
    throw new Error("Network unavailable");
  });
  const caller = "9876543210",
    interaction_id = "farm-offer-offline",
    language = "Telugu";
  const say = async (words: string) => {
    const reply = await desk.turn({ interaction_id, caller, language, words });
    assert.equal(reply.status, "listening", reply.say);
    return reply.say;
  };
  await say(
    "500 కిలోల టమాటాలు. మదనపల్లె రవాణా ₹600, కమీషన్ 0%, నష్టం 0%. చిత్తూరు రవాణా ₹1400, కమీషన్ 2%, నష్టం 0%. ఒకే రోజు ఒకే గ్రేడ్ ధరలతో నికర ఆదాయం పోల్చండి.",
  );
  assert.match(await say("పికప్ ధర కిలోకు ₹29, మొత్తం కోతలు ₹0. పోల్చండి."), /పోల్చనా/);
  assert.match(await say("అవును"), /14500.*14770.*270.*29.54/);
  const check = "రేపు ఉదయం 10 గంటల ముందు పికప్ కంటే చిత్తూరులో కనీసం ₹500 ఎక్కువ వస్తే కాల్ చేయండి.";
  assert.match(await say(check), /10:00.*500.*ఒకసారి/);
  assert.equal(exchange.keeper.of({ kind: "phone", id: "+91" + caller }).length, 0);
  assert.match(await say("అవును"), /సేవ్/);
  assert.equal(exchange.keeper.of({ kind: "phone", id: "+91" + caller }).length, 1);
  assert.equal(requests, 0);
});

test("failed reservations fail closed before an outbound attempt", async (t) => {
  let at = now;
  let attempts = 0;
  const keeper = new Keeper({
    file: null,
    now: () => at,
    afford: () => true,
    words: async (text) => text,
    ring: async (w) => {
      attempts++;
      assert.equal(w.rings, 1);
      assert.ok(w.nextAt > at);
      return true;
    },
  });
  await keeper.loaded;
  const schedule = () => keeper.add({ owner, kind: "reminder", about: "test", language: "en" })!;
  const blocked = schedule();
  const fail = t.mock.method(keeper, "flush", async () => false);
  await keeper.tick();
  assert.equal(attempts, 0);
  assert.equal(blocked.state, "ended");
  fail.mock.restore();
  const normal = schedule();
  await keeper.tick();
  assert.equal(attempts, 1);
  assert.equal(normal.rings, 1);
  at += 5 * 60_000;
  await keeper.tick();
  assert.equal(attempts, 1);
});

test("a saved reservation survives a restart while the dial request is in flight", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "trunk-call-queue-"));
  t.after(async () => rm(folder, { recursive: true, force: true }));
  const file = pathToFileURL(join(folder, "queue.json")).href;
  const requested = Promise.withResolvers<void>(),
    response = Promise.withResolvers<boolean>();
  let at = now,
    attempts = 0;
  const keep = () =>
    new Keeper({
      file,
      now: () => at,
      afford: () => true,
      words: async (text) => text,
      ring: async () => {
        attempts++;
        requested.resolve();
        return response.promise;
      },
    });
  const before = keep();
  await before.loaded;
  const job = before.add({ owner, language: "en", kind: "reminder", about: "offline" })!;
  const started = before.tick();
  try {
    await requested.promise;
    at += 60000;
    const restarted = keep();
    await restarted.loaded;
    const saved = restarted.of(owner)[0]!;
    assert.equal(saved.id, job.id);
    assert.equal(saved.rings, 1);
    assert.ok(saved.nextAt > at);
    await restarted.tick();
    assert.equal(attempts, 1);
  } finally {
    response.resolve(true);
    await started;
  }
});

test("the final check needs an affirmative suffix and a valid IST slot in all three languages", async () => {
  const phrases = [
    watch + " Call me either way.",
    "రేపు ఉదయం 10 గంటల ముందు పికప్ కంటే చిత్తూరులో కనీసం ₹500 ఎక్కువ వస్తే కాల్ చేయండి. లేకపోయినా చెప్పండి.",
    "कल सुबह 10 बजे से पहले पिकअप से चित्तूर में कम से कम ₹500 ज़्यादा मिले तो कॉल करें। नहीं हुआ तो भी बताइए।",
    "Tomorrow, before 10 AM, call me if travelling to Chittoor will earn me at least ₹500 more than selling locally. Otherwise, let me know.",
  ];
  for (const phrase of phrases) assert.deepEqual(advantageDraft(phrase, now), { ...options, eitherWay: true });
  assert.equal(advantageDraft(watch + " Don't call me either way.", now), null);
  assert.equal(advantageDraft(watch + " Call me either way, or don't.", now), null);
  assert.equal(advantageDraft(watch + " Call me either way?", now), null);
  for (const yes of ["అవునండి", "అవును అండి", "Yeah please", "हाँ जी"]) assert.ok(confirmedAlert(yes));
  for (const vague of ["అవునండి కానీ వద్దు", "Yes, if needed", "Yeah?", "Okay maybe", "हाँ जी नहीं"])
    assert.equal(confirmedAlert(vague), false);
  assert.equal(advantageDraft(phrases[3]!.replace("call me if", "call me only if"), now), null);
  const book = (await source().load()).book!;
  for (const eitherWay of [1, "false", "yes", null, {}])
    assert.equal(advantageCondition(book, { ...options, eitherWay }, buyer, now), null);
  assert.equal(advantageCondition(book, { ...options, eitherWay: false }, buyer, now)?.finalAt, undefined);
  assert.equal(advantageCondition(book, { ...options, eitherWay: true, before: "07:14" }, buyer, now), null);
  assert.equal(
    advantageCondition(book, { ...options, eitherWay: true, before: "09:20", date: today }, buyer, now),
    null,
  );
  const c = advantageCondition(book, { ...options, eitherWay: true }, buyer, now)!;
  assert.equal(c.finalAt, inIndia(tomorrow, "09:45"));
  const question = offerQuestion(book, buyer, c, false);
  for (const phrase of [question.en, question.te, question.hi]) assert.match(phrase, /09:45.*10:00/);
  assert.match(question.en, /one call.*target is missed or prices are unavailable/);
});

test("a caller must accept the expanded terms before the operator can schedule a final check", async (t) => {
  const keeper = new Keeper({ file: null });
  await keeper.loaded;
  const events: CallEvent[] = [];
  const call = new Call(languageById("en"), (e) => events.push(e), { open: source(Date.now()).open }, undefined, {
    silent: true,
    owner,
    keeper,
  });
  t.after(() => call.end("done", false));
  t.mock.method(globalThis, "fetch", async () => assert.fail("Unexpected network access"));
  const send = async (words: string) => {
    call.delivered();
    call.heard(words, false);
    await tick();
  };
  const said = () => events.filter((e) => e.type === "operator").at(-1)!.text;
  await send(draft);
  await send(prompt);
  await send("Yes");
  const request = watch + " Call me either way.";
  await send(request);
  assert.match(said(), /one call.*09:45 IST.*unavailable/);
  const old = call.keypadPrompt()!;
  assert.equal(old.question, said());
  assert.equal(call.keypadAnswer(old.id, "3"), false);
  assert.equal(call.keypadAnswer(old.id, "2"), true);
  await tick();
  assert.equal(keeper.of(owner).length, 0);
  await send(request);
  assert.equal(call.keypadAnswer(old.id, "1"), false);
  const current = call.keypadPrompt()!;
  assert.equal(call.keypadAnswer(current.id, "1"), true);
  assert.equal(call.keypadAnswer(current.id, "1"), false);
  await tick();
  const alert = keeper.of(owner)[0]?.condition;
  assert.ok(alert?.test === "advantage");
  assert.equal(alert.finalAt, alert.deadline - 15 * 60_000);
  assert.equal(call.meter.rupees, 0);
});

const finalAt = inIndia(tomorrow, "09:45")!;
const deadline = inIndia(tomorrow, "10:00")!;
async function eitherCase({
  language = "en",
  eitherWay = true,
  minimum = 500,
  recipient = owner,
  file = null as null | string,
} = {}) {
  let at = now;
  const calls: string[] = [];
  const optionsForTest = {
    busy: false,
    afford: true,
    accept: true,
    load: (time: number) => source(time).load(),
    observed: [] as number[],
  };
  const openKeeper = async () => {
    const k = new Keeper({
      file,
      now: () => at,
      afford: () => optionsForTest.afford,
      busy: () => optionsForTest.busy,
      compare: async () => {
        optionsForTest.observed.push(at);
        return optionsForTest.load(at);
      },
      met: async () => assert.fail("must not judge monetary evidence by model"),
      words: async () => assert.fail("must preserve prices locally"),
      ring: async (w: Watch) => {
        calls.push(w.news!.spoken);
        return optionsForTest.accept;
      },
    });
    await k.loaded;
    return k;
  };
  let keeper = await openKeeper();
  const condition = advantageCondition((await source().load()).book!, { ...options, eitherWay, minimum }, buyer, now)!;
  const job = keeper.add({
    owner: recipient,
    kind: "condition",
    language,
    about: "margin",
    comparison,
    condition,
    task: { goal: "margin", siteId: "mandis" },
  })!;
  assert.ok(job);
  const advance = async (time: number) => {
    at = time;
    await keeper.tick();
    await keeper.settled();
  };
  const restart = async () => {
    assert.ok(file);
    await keeper.flush();
    keeper = await openKeeper();
  };
  return { advance, restart, keeper, job, calls, control: optionsForTest };
}

test("a verified final shortfall interrupts the 30 minute cadence and keeps the same one-dial limit", async () => {
  const { job, advance, calls, control } = await eitherCase();
  await advance(finalAt - 15 * 60_000);
  assert.equal(job.nextAt, finalAt);
  await advance(finalAt - 1);
  assert.equal(calls.length, 0);
  await advance(finalAt);
  assert.equal(job.rings, 1);
  assert.equal(job.nextAt, deadline);
  assert.match(calls[0]!, /₹14,770.*₹14,500.*₹270 more.*₹230 short.*₹500/);
  assert.equal(job.news?.proof?.checkedAt, finalAt);
  await advance(finalAt + 60_000);
  await advance(deadline);
  assert.equal(calls.length, 1);
  assert.deepEqual(control.observed, [finalAt - 15 * 60_000, finalAt]);
});

test("an early win replaces the final report, including a delayed or unconfirmed dial", async () => {
  for (const accept of [true, false]) {
    const { job, advance, calls, control } = await eitherCase({ language: "te" });
    control.accept = accept;
    control.load = (time) => source(time, "3,400").load();
    await advance(opening);
    await advance(finalAt);
    await advance(deadline);
    assert.equal(calls.length, 1);
    assert.match(calls[0]!, /760 రూపాయలు/);
    assert.equal(job.rings, 1);
    assert.deepEqual(control.observed, [opening]);
  }
});

test("the final quote can itself reach the target and trigger one win", async () => {
  const { advance, calls, control } = await eitherCase({ language: "hi", minimum: 760 });
  await advance(opening);
  control.load = (time) => source(time, "3,400").load();
  await advance(finalAt);
  assert.equal(calls.length, 1);
  assert.match(calls[0]!, /760 रुपये/);
  assert.doesNotMatch(calls[0]!, /कम हैं/);
});

test("a negative margin remains a loss, and the shortfall includes the full gap", async () => {
  const { advance, calls, control } = await eitherCase();
  control.load = (time) => source(time, "3,200").load();
  await advance(finalAt);
  assert.match(calls[0]!, /₹220 less.*₹720 short/);
});

test("a last failed, old, wrong-grade or pre-final quote cannot be reported as an observed shortfall", async () => {
  for (const load of [
    async () => {
      throw new Error("service unavailable");
    },
    (time: number) => source(time, "3,400", "Green").load(),
    (time: number) => source(time, "3,400", "Red", today).load(),
    (time: number) => source(time - 1, "3,400").load(),
    (time: number) => source(time - QUOTE_LIFE_MS - 1, "3,300").load(),
  ]) {
    const { job, advance, calls, control } = await eitherCase();
    await advance(opening);
    assert.ok(job.proof);
    control.load = load;
    await advance(finalAt);
    assert.equal(job.proof, undefined);
    assert.equal(job.news?.unavailable, true);
    assert.match(calls[0]!, /could not verify/);
    assert.doesNotMatch(calls[0]!, /₹|270|760|service unavailable/);
    await advance(deadline - 1);
    assert.equal(calls.length, 1);
  }
});

test("final failure text is spoken in Telugu or Hindi without a translation request", async () => {
  for (const language of ["te", "hi"]) {
    const { advance, calls, control } = await eitherCase({ language });
    control.load = async () => {
      throw new Error();
    };
    await advance(finalAt);
    assert.match(calls[0]!, language === "te" ? /నిర్ధారించలేకపోయాను/ : /पुष्टि नहीं/);
  }
});

test("ordinary target-only alerts remain quiet when the target is missed or the last quote is unavailable", async () => {
  const { advance, calls, control } = await eitherCase({ eitherWay: false });
  await advance(opening);
  await advance(finalAt);
  control.load = async () => {
    throw new Error();
  };
  await advance(deadline);
  assert.equal(calls.length, 0);
});

test("no late, over-budget or cancelled final dial", async () => {
  for (const reason of ["busy", "afford", "cancel", "late"]) {
    const { job, keeper, advance, calls, control } = await eitherCase();
    if (reason === "busy") control.busy = true;
    if (reason === "afford") control.afford = false;
    if (reason === "cancel") keeper.cancel(job.id, owner);
    await advance(reason === "late" ? deadline : finalAt);
    control.afford = true;
    control.busy = false;
    await advance(deadline + 1);
    assert.equal(calls.length, 0);
    assert.ok(job.state === "cancelled" || job.state === "ended");
  }
});

test("if cancelled during the final price check, a late result cannot cause a dial", async () => {
  const { job, keeper, advance, calls, control } = await eitherCase();
  const started = Promise.withResolvers<void>(),
    release = Promise.withResolvers<void>();
  control.load = async (time) => {
    started.resolve();
    await release.promise;
    return source(time).load();
  };
  const checking = advance(finalAt);
  await started.promise;
  assert.equal(keeper.cancel(job.id, owner), true);
  release.resolve();
  await checking;
  assert.equal(calls.length, 0);
  assert.equal(job.state, "cancelled");
});

test("a final report survives a restart and never dials twice", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "trunk-call-final-"));
  t.after(async () => rm(folder, { recursive: true, force: true }));
  const file = pathToFileURL(join(folder, "queue.json")).href;
  const { advance, restart, calls } = await eitherCase({ file, language: "te" });
  await advance(finalAt - 10 * 60_000);
  await restart();
  await advance(finalAt);
  await restart();
  await advance(finalAt + 60_000);
  assert.equal(calls.length, 1);
  assert.match(calls[0]!, /270 రూపాయలు.*230 రూపాయలు/);
});

test("an answered browser final update plays in the chosen language and a second pickup is refused", async () => {
  const recipient: Owner = { kind: "browser", id: "browser-test" };
  const { advance, keeper, job, calls } = await eitherCase({ recipient, language: "hi", minimum: 800 });
  await advance(finalAt);
  await advance(finalAt + 60_000);
  assert.equal(calls.length, 1);
  const result = keeper.pickUp(job.id, recipient);
  assert.match(result!.news!.spoken, /270 रुपये.*530 रुपये/);
  assert.equal(keeper.pickUp(job.id, recipient), null);
});

test("the owner's timeline distinguishes a missed target, a source failure and a later win", async () => {
  const recipient: Owner = { kind: "browser", id: "owner" };
  const { advance, keeper, control } = await eitherCase({ recipient });
  const current = () => keeper.history(recipient)[0]!;
  assert.equal(current().finalAt, finalAt);
  assert.equal(current().decision, undefined);
  await advance(opening);
  assert.equal(current().decision, "Chittoor +₹270 vs pickup. ₹230 short of ₹500. Waiting.");
  assert.ok(current().proof);
  control.load = async () => {
    throw new Error("private provider text");
  };
  await advance(opening + 30 * 60_000);
  assert.equal(current().decision, "No verified, comparable prices. Waiting for a fresh check.");
  assert.equal(current().proof, undefined);
  control.load = (time) => source(time, "3,400").load();
  await advance(opening + 60 * 60_000);
  assert.equal(current().decision, "Chittoor +₹760 vs pickup. Target of ₹500 reached.");
  assert.equal(current().checks.length, 3);
  assert.deepEqual(keeper.history({ ...recipient, id: "other" }), []);
});

test("a closed or busy browser cannot deliver a stale early result in place of a fresh final check", async () => {
  const recipient: Owner = { kind: "browser", id: "owner" };
  const { advance, keeper, control, calls, job } = await eitherCase({ recipient });
  control.busy = true;
  control.load = (time) => source(time, "3,400").load();
  await advance(finalAt - 60_000);
  assert.equal(job.state, "ringing");
  control.busy = false;
  control.load = (time) => source(time, "3,300").load();
  await advance(finalAt);
  await advance(finalAt + 5000);
  assert.equal(calls.length, 1);
  assert.match(calls[0]!, /₹230 short/);
  assert.match(keeper.history(recipient)[0]!.decision!, /Final check/);
  await advance(finalAt + QUOTE_LIFE_MS + 10_000);
  assert.equal(keeper.pickUp(job.id, recipient), null);
  assert.equal(job.state, "ended");
  await advance(deadline - 1);
  assert.equal(calls.length, 1);
});
