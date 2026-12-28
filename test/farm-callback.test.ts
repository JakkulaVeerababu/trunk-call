import assert from "node:assert/strict";
import { test } from "node:test";
import { Call } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { FarmCallback } from "../src/farm-callback.ts";
import { Keeper, type Owner } from "../src/watch.ts";
import { inIndia, isoDay } from "../src/when.ts";

const start = inIndia("2026-12-28", "11:00")!,
  due = inIndia("2026-12-29", "06:00")!;
const owner: Owner = { kind: "phone", id: "simulated-only" };
const ask = "If there is no rain tomorrow call me at 6 AM with the tomato price in Madanapalle";
const te = "రేపు వర్షం పడుతుందో చూడు. వర్షం పడకపోతే ఉదయం 6 గంటలకు నాకు కాల్ చేయి. టమాటా ధర కూడా చెప్పు.";
const hi = "कल बारिश न हो तो सुबह ६ बजे चित्तूर में टमाटर का भाव बताने के लिए कॉल करो";
async function fixture(rain: number | undefined, offset = 0) {
  let now = start,
    checks = 0,
    rings = 0;
  const keeper = new Keeper({
    file: null,
    now: () => now,
    afford: () => true,
    weather: async () => ({
      url: "https://www.yr.no/en/forecast/daily-table/test",
      rain,
      low: 20,
      high: 27,
      quotes: ["forecast"],
    }),
    quote: async () => {
      checks++;
      return {
        grade: "Red",
        date: isoDay(now + offset),
        modal: 220000,
        url: "https://mandibhavindia.in/en/mandi/test",
        quotes: ["Tomato row"],
      };
    },
    words: async () => assert.fail("no translation required"),
    ring: async () => {
      rings++;
      return true;
    },
  });
  await keeper.loaded;
  const farm = new FarmCallback();
  return {
    keeper,
    checks: () => checks,
    rings: () => rings,
    say: (w: string, lang = "en") => farm.reply(w, lang, keeper, owner, now),
    tick: async (at: number) => {
      now = at;
      await keeper.tick();
      await keeper.settled();
    },
  };
}
for (const [lang, line, yes, town] of [
  ["en", ask, "yes", "Madanapalle"],
  ["te", te, "అవునండి", "మదనపల్లె"],
  ["hi", hi, "हाँ", "चित्तूर"],
] as const) {
  test(
    lang + " compound task verifies tomorrow's forecast, a single market, price and receipt independently",
    async () => {
      const { say, keeper, tick, rings } = await fixture(0);
      const initial = await say(line, lang);
      if (lang === "te") {
        assert.match(initial!.text, /మార్క.ట్/);
        await say(town, lang);
      } else assert.ok(initial?.text.includes(town));
      assert.equal(keeper.of(owner).length, 0);
      assert.ok((await say(yes, lang))?.saved);
      assert.equal((await say(yes, lang))?.saved, undefined);
      const job = keeper.of(owner)[0]!;
      assert.equal(job.due, due);
      await tick(due - 1);
      assert.equal(rings(), 0);
      await tick(due);
      assert.equal(rings(), 1);
      assert.match(job.news!.spoken, /2,200/);
      await tick(due + 60000);
      assert.equal(rings(), 1);
      keeper.carrierReport(job.id, owner, "test", "connected", 10, false);
      const receipt = () => keeper.history(owner)[0]!.receipt;
      assert.equal(receipt().checked, true);
      assert.equal(receipt().connected, true);
      assert.equal(receipt().acknowledged, false);
      assert.equal(keeper.receipt(job.id, owner), true);
      assert.equal(receipt().acknowledged, true);
      assert.equal(receipt().completed, false);
    },
  );
}
for (const rain of [undefined, 0.1, 10])
  test("never ring on unknown or non-zero rain: " + rain, async () => {
    const { say, tick, rings, keeper } = await fixture(rain);
    await say(ask);
    await say("confirm");
    await tick(due);
    assert.equal(rings(), 0);
    assert.equal(keeper.history(owner)[0]?.state, "ended");
  });
test("a multi-step dry report omits stale prices and never repeats a phone attempt", async () => {
  const { say, tick, rings, keeper } = await fixture(0, -86400000);
  await say(ask);
  await say("confirm");
  await tick(due);
  assert.doesNotMatch(keeper.of(owner)[0]!.news!.spoken, /2,200/);
  assert.match(keeper.of(owner)[0]!.news!.spoken, /couldn't verify/);
  await tick(due + 6 * 60000);
  assert.equal(rings(), 1);
});
test("local watch stops after three failures and never quotes stale rows", async () => {
  const { say, tick, rings, checks, keeper } = await fixture(0, -86400000);
  await say("watch local price");
  await say("Chittoor");
  await say("Onion");
  await say("yes");
  for (let i = 0; i < 6; i++) await tick(start + i * 30 * 60000);
  assert.equal(checks(), 3);
  assert.equal(rings(), 0);
  assert.equal(keeper.history(owner)[0]?.state, "ended");
});
test("no ambiguous place, stale consent, topic switch or rejected plan can create a callback", async () => {
  const { say, tick, keeper } = await fixture(0);
  for (const text of [ask + " or Chittoor", ask + " at 7", ask + " daily", ask + " above ₹200", ask + " and brinjal"]) {
    await say(text);
    await say("yes");
    assert.equal(keeper.of(owner).length, 0, text);
  }
  await say(ask);
  await say("what trains are there?");
  await say("yes");
  await say(ask);
  await say("no");
  await say("yes");
  await say(ask);
  await tick(start + 91000);
  await say("yes");
  assert.equal(keeper.of(owner).length, 0);
  await say(ask);
  await say("actually Chittoor");
  await say("yes");
  assert.equal(keeper.of(owner)[0]!.farm?.town, "Chittoor");
  await say("cancel market watch");
  await tick(due);
  assert.equal(keeper.of(owner).length, 0);
});
test("real operator short-circuits the language planner for a structured local request", async (t) => {
  const { keeper } = await fixture(0);
  const answers: string[] = [];
  t.mock.method(globalThis, "fetch", () => assert.fail("no network"));
  const call = new Call(
    languageById("te"),
    (e) => {
      if (e.type === "operator") answers.push(e.text);
    },
    {},
    undefined,
    { owner, keeper, silent: true, requireCallbackConsent: true },
  );
  t.after(() => call.end("test", false));
  t.mock.method(Date, "now", () => start);
  for (const w of [te, "మదనపల్లె", "అవును"]) {
    call.heard(w, false);
    await (call as unknown as { turns: Promise<void> }).turns;
  }
  assert.equal(keeper.of(owner)[0]?.farm?.item, "Tomato", JSON.stringify(answers));
});

test("nearest supported market is only proposed on a same-state town match and still needs explicit consent", async () => {
  const { keeper } = await fixture(0);
  const plan = new FarmCallback();
  const gap = { place: "Rayachoti", state: "Andhra Pradesh", item: "Tomato" };
  assert.doesNotMatch(plan.suggest({ ...gap, state: "Telangana" }, "en", start), /Madanapalle/);
  assert.doesNotMatch(plan.suggest({ ...gap, place: "Unknown" }, "en", start), /Madanapalle/);
  assert.match(plan.suggest(gap, "en", start), /Madanapalle/);
  const draft = await plan.reply("watch local price", "en", keeper, owner, start);
  assert.match(draft!.text, /Madanapalle Tomato/);
  assert.equal(keeper.of(owner).length, 0);
  await plan.reply("no", "en", keeper, owner, start);
  await plan.reply("yes", "en", keeper, owner, start);
  assert.equal(keeper.of(owner).length, 0);
});
