import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { alertCondition } from "../src/delegation.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import {
  comparisonDraft,
  confirmedAlert,
  requestedThreshold,
  reviseMarkets,
  revisionDraft,
  thresholdSummary,
} from "../src/operator/market-turn.ts";
import {
  type Comparison,
  compareMarkets,
  comparisonWords,
  type NetCondition,
  netAlert,
  netCondition,
  QUOTE_LIFE_MS,
  type QuoteBook,
  recalculate,
} from "../src/operator/markets.ts";
import type { TaskHooks } from "../src/operator/navigator.ts";
import { Keeper, type Owner, type Watch } from "../src/watch.ts";
import { isoDay } from "../src/when.ts";

const now = Date.parse("2026-12-26T14:05:00+05:30");
const draft =
  "Compare net proceeds for 500 kg of Tomato at Madanapalle, Annamayya, Andhra Pradesh (₹600 per trip, 0% commission) and Chittoor, Chittoor, Andhra Pradesh (₹1400 per trip, 2% commission). Use comparable mandi prices.";
const comparison = comparisonDraft(draft)!;
const change = "Change my load to 800 kilograms.";
const costs = "Change Chittoor transport to ₹1,000 and Chittoor commission to 1.5%.";
const notify = "Call me when the best net proceeds for this load exceed 15000 rupees.";
const hooks: TaskHooks = {
  signal: new AbortController().signal,
  emit: () => {},
  ask: async () => "",
  confirm: async () => false,
};
const owner: Owner = { id: "a", kind: "browser" };

function markets(day = isoDay(now), grade = "Red · FAQ", price = "3,300") {
  let calls = 0;
  async function open() {
    calls++;
    let url = "";
    return {
      async openUntil(address: string) {
        url = address;
        const place = address.endsWith("/chittoor") ? "Chittoor" : "Madanapalle";
        return [
          place + " Mandi Bhav Today",
          "All rates in ₹/quintal (100 kg).",
          "Commodity\tVariety / Grade\tMin\tMax\tModal\tDate",
          ["Tomato", grade, "₹2,000", "₹4,000", "₹" + (place === "Chittoor" ? price : "2,800"), day].join("\t"),
        ].join("\n");
      },
      observe: async () => ({ url, title: "", screenshot: "" }),
      close: async () => {},
    } as unknown as OperatorBrowser;
  }
  return {
    open,
    opened: () => calls,
    lookup: (when = now) => compareMarkets(comparison, hooks, { navigator: { open } }, new Date(when)),
  };
}

const schedule = (keeper: Keeper, condition: NetCondition, request = comparison, who = owner) =>
  keeper.add({
    kind: "condition",
    task: { goal: "Compare the net estimates", siteId: "mandis" },
    about: "net exceeds the target",
    owner: who,
    language: "en",
    comparison: request,
    condition,
  });

test("the editable market form and follow-ups use a narrow grammar and keep zero explicit", () => {
  assert.ok(comparison);
  assert.equal(comparison.markets[0]?.commissionPct, 0);
  assert.equal(comparisonDraft(draft.replace(" at Madanapalle", ", grade Red at Madanapalle"))?.grade, "Red");
  assert.equal(comparisonDraft(draft.replace("0% commission", "commission")), null);
  assert.equal(comparisonDraft(draft + " Forget the costs."), null);
  assert.equal(comparisonDraft(draft.replace("2%", "105%")), null);
  assert.equal(revisionDraft(change)?.quantityKg, 800);
  assert.equal(revisionDraft("Change my load to 800 kg and also the freight."), null);
  assert.equal(revisionDraft("Change Chittoor transport to ₹1,00."), null);
  assert.equal(revisionDraft("Change Chittoor commission to 1.5 rupees."), null);
  assert.equal(revisionDraft("Set Madanapalle trip cost to 0 rupees.")?.changes[0]?.amount, 0);
  assert.equal(requestedThreshold(notify.replace("15000 rupees", "₹15,000")), 15000);
  assert.equal(requestedThreshold(notify), 15000);
  assert.equal(requestedThreshold("Call me when the best net proceeds for this load exceed 15 rupees per kg."), null);
  assert.equal(alertCondition({ test: "above", number: 15000, per: "other" }, "net proceeds", "compare"), null);
  for (const words of ["yes", "Yes please.", "అవును", "हाँ", "ஆம\u0bcd"]) assert.ok(confirmedAlert(words), words);
  for (const words of ["yes but change the rate", "sure?", "maybe", "no", "yes?"])
    assert.equal(confirmedAlert(words), false);
});

test("native digits, spoken mixed commands and strict approvals stay local", () => {
  for (const words of [
    "నా లోడ్‌ను ౮౦౦ కిలోలకు మార్చండి.",
    "నా load 800 kg కి change చేయండి",
    "naa load 800 kg ki marchu",
    "मेरा लोड ८०० किलो कर दो।",
    "मेरे वजन को 800 किलोग्राम कर दीजिए",
  ]) {
    assert.deepEqual(revisionDraft(words), { quantityKg: 800, changes: [] }, words);
  }
  for (const words of [
    "నా లోడ్ 800 కిలోలకు మార్చకండి",
    "naa load 800 kg ki marchu and call me",
    "मेरा लोड ८०० किलो मत कर दो।",
  ]) {
    assert.equal(revisionDraft(words), null, words);
  }
  for (const words of [
    "ఈ లోడ్ కి అత్యధిక నికర ఆదాయం ౧౫,౦౦౦ రూపాయలు దాటితే నాకు కాల్ చేయండి.",
    "ఈ load కి best net proceeds 15000 rupees దాటితే call చేయండి",
    "ee load ki best net amount 15000 rupees daatithe call cheyandi",
    "इस लोड की सबसे ज़्यादा शुद्ध कमाई १५,००० रुपये से ऊपर हो तो मुझे कॉल करें।",
    "इस खेप की अधिकतम शुद्ध आय 15000 रुपये से अधिक हो जाए तो फोन करें।",
  ])
    assert.equal(requestedThreshold(words), 15000, words);
  for (const words of [
    "ఈ లోడ్ కి అత్యధిక నికర ఆదాయం 15000 రూపాయలు దాటితే నాకు కాల్ చేయకండి.",
    "इस लोड की अधिकतम शुद्ध आय 15000 रुपये से कम हो तो मुझे कॉल करें।",
    "ee load ki best net amount 15000 rupees per kg daatithe call cheyandi",
  ])
    assert.equal(requestedThreshold(words), null);
  for (const words of ["అవును, కాల్ చేయండి.", "avunu call cheyandi", "जी हाँ।", "हाँ, कॉल करें।"])
    assert.ok(confirmedAlert(words), words);
  for (const words of ["అవును కానీ వద్దు", "అవునా?", "हाँ, लेकिन बाद में", "जी हाँ?"])
    assert.equal(confirmedAlert(words), false);
});

test("Telugu and Hindi comparison speech retains every market amount, date, costs and qualification", async () => {
  const result = await markets().lookup();
  const condition = netCondition(result.book!, 15000, now)!;
  assert.equal(comparisonWords(result, "en"), null);
  assert.equal(comparisonWords({ ...result, book: undefined }, "te"), null);
  for (const lang of ["te", "hi"]) {
    const words = comparisonWords(result, lang)!;
    for (const part of [
      "26",
      "2026",
      "500",
      "Tomato",
      "Red · FAQ",
      "Chittoor",
      "3300",
      "16500",
      "1400",
      "330",
      "14770",
      "Madanapalle",
      "2800",
      "14000",
      "600",
      "13400",
      "1370",
      lang === "te" ? "డిసెంబర్" : "दिसंबर",
      lang === "te" ? "ఇతర ఖర్చులు" : "बाकी खर्च",
      lang === "te" ? "ప్రభుత్వ వెబ్‌సైట్ కాదు" : "सरकारी वेबसाइट नहीं",
    ]) {
      assert.ok(words.includes(part), part + " missing in " + words);
    }
    const prompt = thresholdSummary(comparison, condition, lang).localized!;
    for (const part of ["500", "Red · FAQ", "Madanapalle", "Chittoor", "600", "1400", "15000", "14", "3"])
      assert.ok(prompt.includes(part), prompt);
    const fractional = recalculate(result.book!, { ...comparison, quantityKg: 500.5 }, hooks, now)!;
    assert.match(comparisonWords(fractional, lang)!, lang === "te" ? /17 పైసలు/ : /17 पैसे/);
    const bad = structuredClone(result);
    bad.book!.offers[0]!.modal++;
    assert.equal(comparisonWords(bad, lang), null);
  }
});

test("the whole-load calculation can change costs and kilograms without changing evidence or reopening a page", async () => {
  const source = markets();
  const result = await source.lookup();
  const book = result.book!;
  const patch = revisionDraft(costs.replace("Change ", "Change my load to 800 kg and "))!;
  const revised = reviseMarkets(book.request, patch);
  assert.ok(revised);
  const updated = recalculate(book, revised, hooks, now + 1500);
  assert.equal(updated?.status, "done");
  assert.match(updated.answer, /Chittoor ₹25,004, Madanapalle ₹21,800/);
  assert.equal(updated.book?.checkedAt, now);
  assert.equal(source.opened(), 2);
  assert.equal(book.request.quantityKg, 500);
  assert.equal(book.request.markets[1]?.transport, 1400);
  assert.deepEqual(result.sources, updated.sources);
  assert.equal(recalculate(updated.book!, comparison, hooks, now + QUOTE_LIFE_MS + 1), null);
  assert.equal(recalculate(book, { ...revised, item: "Potato" }, hooks, now), null);
  assert.equal(recalculate(book, { ...revised, grade: "White" }, hooks, now), null);
  const changed = structuredClone(revised);
  changed.markets[1]!.district = "Another";
  assert.equal(recalculate(book, changed, hooks, now), null);
  const edit = { market: "Chittoor", field: "transport", amount: 0 };
  for (const changes of [
    [{ ...edit, market: "Unknown" }],
    [edit, edit],
    [{ ...edit, amount: -1 }],
    [{ ...edit, field: "modal" }],
  ]) {
    assert.equal(reviseMarkets(comparison, { quantityKg: -1, changes }), null);
  }
});

test("strict whole-load targets derive from real source cells, including paise, never a larger gross or generated wording", async () => {
  const result = await markets().lookup();
  const book = result.book!;
  for (const amount of [-1, 0, 15000.005, Infinity, "15000", undefined])
    assert.equal(netCondition(book, amount, now), null);
  const threshold = netCondition(book, 14770, now)!;
  assert.equal(netAlert(comparison, threshold, result, now).met, false);
  const lower = { ...threshold, number: 14769.99 };
  assert.equal(result.status, "done");
  const tampered = { ...result, answer: "Random 99999999." };
  assert.equal(netAlert(comparison, threshold, tampered, now).met, false);
  const triggered = netAlert(comparison, lower, tampered, now);
  assert.ok(triggered.met);
  assert.match(triggered.answer!, /₹14,770/);
  assert.ok(!triggered.answer!.includes("99999999"));
  assert.equal(netAlert(comparison, lower, { ...result, book: undefined }, now).met, false);
  assert.equal(netAlert({ ...comparison, quantityKg: 600 }, lower, result, now).met, false);
  assert.equal(netAlert(comparison, lower, result, now + QUOTE_LIFE_MS + 1).met, false);
  for (const service of [markets("2026-12-25"), markets("2026-12-26", "Green")]) {
    const different = await service.lookup();
    assert.ok(different.book);
    assert.equal(netAlert(comparison, lower, different, now).met, false);
  }
  const bad: QuoteBook = structuredClone(book);
  bad.offers[1]!.modal = 399999;
  assert.equal(netAlert(comparison, lower, { ...result, book: bad }, now).met, false);
});

test("a net alert saves a fixed load once, checks fresh prices each time, and delivers once to the right owner", async () => {
  const source = markets();
  const before = await source.lookup();
  const condition = netCondition(before.book!, 15000, now)!;
  const rings: Watch[] = [];
  let at = now,
    calls = 0;
  const keeper = new Keeper({
    file: null,
    now: () => at,
    words: async (t) => t,
    afford: () => true,
    met: async () => assert.fail("never use model-based thresholds"),
    compare: async () => (++calls === 1 ? source : markets(isoDay(at), "Red · FAQ", "3,400")).lookup(at),
    ring: async (watch) => {
      rings.push(watch);
      return true;
    },
  });
  await keeper.loaded;
  const original = structuredClone(comparison);
  const watch = schedule(keeper, condition, original)!;
  original.quantityKg = 400;
  assert.equal(watch.comparison?.quantityKg, 500);
  assert.equal(schedule(keeper, condition, { ...comparison, markets: [...comparison.markets].reverse() }), null);
  await keeper.tick();
  await keeper.settled();
  assert.equal(calls, 1);
  assert.equal(watch.state, "waiting");
  assert.equal(rings.length, 0);
  at += 3 * 3600_000;
  await keeper.tick();
  await keeper.settled();
  assert.equal(calls, 2);
  assert.equal(rings.length, 1);
  assert.equal(keeper.pickUp(watch.id, { ...owner, id: "b" }), null);
  const told = keeper.pickUp(watch.id, owner);
  assert.match(told?.news?.english ?? "", /₹15,260/);
  assert.equal(told?.proof?.sources?.length, 2);
  assert.equal(keeper.pickUp(watch.id, owner), null);
  at += 3 * 3600_000;
  await keeper.tick();
  await keeper.settled();
  assert.equal(rings.length, 1);
});

test("a busy phone waits for an updated check before dialing, and cancellation suppresses a pending result", async () => {
  let at = now,
    busy = true,
    rings = 0,
    checks = 0;
  const source = markets();
  const condition = netCondition((await source.lookup()).book!, 14500, now)!;
  const gate = Promise.withResolvers<void>();
  const keeper = new Keeper({
    file: null,
    now: () => at,
    words: async (t) => t,
    afford: () => true,
    busy: () => busy,
    compare: async () => {
      if (++checks > 1) await gate.promise;
      return source.lookup(at);
    },
    ring: async () => {
      rings++;
      return true;
    },
  });
  await keeper.loaded;
  const who = { ...owner, kind: "phone" as const };
  const job = schedule(keeper, condition, comparison, who)!;
  await keeper.tick();
  await keeper.settled();
  assert.equal(job.state, "ringing");
  assert.equal(rings, 0);
  busy = false;
  at += QUOTE_LIFE_MS + 1;
  await keeper.tick();
  await keeper.tick();
  assert.equal(checks, 2);
  assert.ok(keeper.cancel(job.id, who));
  gate.resolve();
  await keeper.settled();
  assert.equal(job.state, "cancelled");
  assert.equal(rings, 0);
});

test("an in-flight ring is never started twice and late browser pickup refreshes before delivery", async () => {
  let at = now,
    rings = 0;
  const gate = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  const source = markets();
  const condition = netCondition((await source.lookup()).book!, 14500, now)!;
  const keeper = new Keeper({
    file: null,
    now: () => at,
    words: async (t) => t,
    afford: () => true,
    compare: async () => source.lookup(at),
    ring: async () => {
      rings++;
      started.resolve();
      await gate.promise;
      return true;
    },
  });
  await keeper.loaded;
  const job = schedule(keeper, condition)!;
  await keeper.tick();
  await started.promise;
  const second = keeper.tick();
  await tick();
  gate.resolve();
  await second;
  await keeper.settled();
  assert.equal(rings, 1);
  at += QUOTE_LIFE_MS + 1;
  assert.equal(keeper.pickUp(job.id, owner), null);
  assert.equal(job.state, "waiting");
  assert.equal(job.news, undefined);
  await keeper.tick();
  await keeper.settled();
  assert.equal(rings, 2);
  assert.equal(keeper.pickUp(job.id, owner)?.proof?.checkedAt, at);
});

test("a comparison, an edit, refusal and affirmative confirmation run through the real caller without an API key", async (t) => {
  const service = markets(isoDay());
  const keeper = new Keeper({ file: null });
  await keeper.loaded;
  const events: CallEvent[] = [];
  const call = new Call(languageById("en"), (e) => events.push(e), { open: service.open }, undefined, {
    silent: true,
    owner,
    keeper,
  });
  t.after(() => call.end("done", false));
  t.mock.method(globalThis, "fetch", async () => assert.fail("no requests"));
  const send = async (words: string) => {
    call.heard(words, false);
    await tick();
  };
  await send(draft);
  assert.equal(events.find((e) => e.type === "proof")?.sources?.length, 2);
  call.delivered();
  await send(change);
  call.delivered();
  assert.equal(service.opened(), 2);
  assert.match(events.filter((e) => e.type === "proof").at(-1)!.answer, /800 kg/);
  await send(costs);
  call.delivered();
  assert.equal(service.opened(), 2);
  assert.match(events.filter((e) => e.type === "operator").at(-1)!.text, /₹25,004.*Mandi Bhav India/);
  await send(notify);
  assert.ok(call.waitingForCaller());
  assert.equal(keeper.of(owner).length, 0);
  assert.match(events.filter((e) => e.type === "operator").at(-1)!.text, /800 kg.*₹15,000.*₹600.*₹1,000.*1.5%/);
  await send("No");
  assert.equal(keeper.of(owner).length, 0);
  await send(notify);
  await send("Yes");
  assert.equal(keeper.of(owner).length, 1);
  assert.equal(keeper.of(owner)[0]?.comparison?.quantityKg, 800);
  assert.equal(keeper.of(owner)[0]?.condition?.test, "net_above");
  assert.equal(call.meter.rupees, 0);
  assert.equal(events.filter((e) => e.type === "problem").length, 0);
});
