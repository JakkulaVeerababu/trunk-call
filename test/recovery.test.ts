import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { Call, type CallEvent } from "../src/call.ts";
import { Exchange } from "../src/exchange.ts";
import type { OperatorBrowser } from "../src/operator/browser.ts";
import { comparisonDraft } from "../src/operator/market-turn.ts";
import { PhoneDesk, type PhoneReply } from "../src/phone.ts";
import { Recovery, type Restore } from "../src/recover.ts";
import { isoDay } from "../src/when.ts";
import { WHOLE } from "./pace.ts";

const phone = "+919876543210",
  other = "+919876543211";
const query =
  "Compare net proceeds for 500 kg of Tomato at Madanapalle, Annamayya, Andhra Pradesh (₹600 per trip, 0% commission) and Chittoor, Chittoor, Andhra Pradesh (₹1400 per trip, 2% commission, 5% spoilage). Use comparable mandi prices.";
const comparison = comparisonDraft(query)!;

function digits(reply: Restore | PhoneReply) {
  assert.ok("say" in reply);
  const issued = reply.say.match(/\d(?:, \d){7}/g);
  assert.equal(issued?.length, 2, "Read back exactly eight digits twice");
  assert.ok(issued?.[0] === issued?.[1]);
  return issued![0]!.replace(/, /g, "");
}
const native = (s: string, zero: string) =>
  [...s].map((d) => String.fromCharCode(zero.charCodeAt(0) + Number(d))).join(" ");

test("recovery restores only a copy of validated market inputs once and never restores consent", () => {
  const r = new Recovery();
  const input = structuredClone(comparison);
  assert.ok("say" in r.turn("one", phone, "save my comparison", "en", { ...input, quantityKg: -1 }));
  const code = digits(r.turn("one", phone, "save my comparison", "en", input));
  input.markets[0]!.transport = 9;
  input.quantityKg = 10;
  const restored = r.turn("new", phone, "resume comparison " + code, "en");
  assert.ok("draft" in restored);
  assert.deepEqual(JSON.parse(JSON.stringify(restored.draft)), JSON.parse(JSON.stringify(comparison)));
  assert.ok("say" in r.turn("replay", phone, "resume comparison " + code, "en"));
  assert.ok(r.handles("replay", code));
  assert.ok("say" in r.turn("replay", phone, code, "en"));
  assert.ok(!r.handles("replay", "what is today's weather"));
});

test("a different, missing or changed caller cannot resume or clear the original phone's draft", () => {
  const r = new Recovery();
  const code = digits(r.turn("one", phone, "save this comparison", "en", comparison));
  for (const mobile of [null, "", "unknown", other]) {
    assert.ok("say" in r.turn("other", mobile, "resume comparison " + code, "en"));
    r.turn("other", mobile, "forget my comparison", "en");
  }
  r.turn("new", phone, "resume comparison", "en");
  assert.ok("say" in r.turn("new", other, code, "en"));
  assert.ok("say" in r.turn("new", phone, code, "en"));
  assert.ok("draft" in r.turn("new", phone, "resume my farm plan " + code, "en"));
});

test("expiry is absolute at ten minutes and the one-minute prompt cannot collect a later bare code", () => {
  for (const age of [599999, 600000]) {
    let now = 0;
    const r = new Recovery(() => now);
    const code = digits(r.turn("a", phone, "save my place", "en", comparison));
    r.turn("b", phone, "resume comparison", "en");
    now = 60_000;
    r.sweep();
    assert.ok(!r.handles("b", "a new question"));
    assert.ok(r.handles("b", code));
    assert.ok("say" in r.turn("b", phone, code, "en"));
    now = age;
    assert.equal("draft" in r.turn("b", phone, "resume comparison " + code, "en"), age < 600000);
  }
});

test("five failed attempts clear a saved draft across calls, including outstanding prompts", () => {
  for (const attempts of [4, 5]) {
    const r = new Recovery();
    const code = digits(r.turn("a", phone, "save my comparison", "en", comparison));
    r.turn("pending", phone, "resume comparison", "en");
    for (let i = 0; i < attempts; i++)
      assert.ok("say" in r.turn("call-" + i, phone, "resume comparison 00000000", "en"));
    assert.equal(r.handles("pending", "waiting"), attempts < 5);
    assert.equal("draft" in r.turn("next", phone, "resume comparison " + code, "en"), attempts < 5);
  }
});

test("closing a prompt, clearing an entry and saving a new comparison have separate lifetimes", () => {
  const r = new Recovery();
  const first = digits(r.turn("save", phone, "save my comparison", "en", comparison));
  r.turn("prompt", phone, "resume comparison", "en");
  r.close("prompt");
  assert.ok("say" in r.turn("prompt", phone, first, "en"));
  r.turn("prompt", phone, "resume comparison", "en");
  const second = digits(r.turn("change", phone, "save my comparison", "en", { ...comparison, quantityKg: 400 }));
  assert.ok(!r.handles("prompt", "waiting"));
  assert.ok("say" in r.turn("prompt", phone, second, "en"));
  r.turn("again", phone, "resume comparison", "en");
  r.turn("clear", phone, "forget my saved comparison", "en");
  assert.ok(!r.handles("again", "waiting"));
  assert.ok("say" in r.turn("other", phone, "resume comparison " + second, "en"));
});

test("Hindi and Telugu voice prompts accept local numerals without accepting extra words", () => {
  for (const [lang, save, resume, zero] of [
    ["te", "పోలిక దాచండి", "పోలిక కొనసాగించండి", "౦"],
    ["hi", "तुलना सहेजें", "तुलना जारी रखो", "०"],
  ] as const) {
    const r = new Recovery();
    assert.equal(r.saving(save), true);
    assert.equal(r.saving("do not save my comparison"), false);
    const code = native(digits(r.turn("one", phone, save, lang, comparison)), zero);
    assert.ok(r.handles("two", resume));
    r.turn("two", phone, resume, lang);
    assert.ok("say" in r.turn("two", phone, code + " and call me", lang));
    r.turn("two", phone, resume, lang);
    assert.ok("draft" in r.turn("two", phone, code + "।", lang));
    assert.ok(r.handles("two", code));
    assert.ok("say" in r.turn("two", phone, code, lang));
  }
});

test("PhoneDesk reopens both market pages with today's rates and keeps recovery digits away from Call", {
  timeout: 5000,
}, async (t) => {
  t.mock.method(globalThis, "fetch", async () => assert.fail("External requests are forbidden in this fixture"));
  let rate = "3,300",
    pages = 0,
    dials = 0;
  const exchange = new Exchange(null, async () => {
    dials++;
    return false;
  });
  const seen: CallEvent[] = [],
    calls: Call[] = [];
  const open = async () => {
    let url = "";
    return {
      async openUntil(address: string) {
        pages++;
        url = address;
        const town = url.endsWith("/chittoor") ? "Chittoor" : "Madanapalle";
        return [
          town + " Mandi Bhav Today",
          "Quoted in ₹/quintal (100 kg).",
          "Commodity\tVariety / Grade\tMin\tMax\tModal\tDate",
          ["Tomato", "Red", "₹2,000", "₹4,000", "₹" + (town === "Chittoor" ? rate : "2,800"), isoDay()].join("\t"),
        ].join("\n");
      },
      observe: async () => ({ url, title: "", screenshot: "" }),
      close: async () => {},
    } as unknown as OperatorBrowser;
  };
  const desk = new PhoneDesk(
    exchange,
    8,
    (language, emit, service, owner) => {
      const call = new Call(
        language,
        (e) => {
          seen.push(e);
          emit(e);
        },
        { open },
        undefined,
        { silent: true, owner, keeper: service.keeper, requireCallbackConsent: true },
      );
      calls.push(call);
      return call;
    },
    0,
  );
  desk.pace = WHOLE;
  t.after(() => calls.forEach((call) => call.end("test", false)));
  const turn = async (id: string, words: string, caller = phone, language = "en") => {
    let reply = await desk.turn({ interaction_id: id, caller, language, words });
    await tick();
    if (reply.status === "working") reply = await desk.wait({ interaction_id: id });
    return reply;
  };
  await turn("first", query);
  assert.equal(pages, 2);
  const code = digits(await turn("first", "save my comparison"));
  await desk.ended({ interaction_id: "first" });
  rate = "3,700";
  const wrong = await turn("wrong", "resume comparison " + code, other);
  assert.match(wrong.say, /couldn't open/);
  assert.equal(pages, 2);
  const start = await turn("second", "పోలిక కొనసాగించండి", phone, "te");
  assert.match(start.say, /ఎనిమిది/);
  const numeric = native(code, "౦");
  await turn("second", numeric, phone, "te");
  assert.equal(pages, 4);
  const proofs = seen.filter((event) => event.type === "proof");
  assert.equal(proofs.length, 2);
  assert.notEqual(proofs[0]!.answer, proofs[1]!.answer);
  assert.ok(proofs[1]!.sources?.some((s) => s.quotes.some((q) => q.includes("3,700"))));
  await turn("second", numeric, phone, "te");
  await turn("third", "resume comparison " + code);
  assert.equal(pages, 4);
  assert.deepEqual(
    seen.filter((event) => event.type === "caller").map((event) => event.text),
    [query],
  );
  assert.equal(exchange.keeper.of({ kind: "phone", id: phone }).length, 0);
  assert.equal(dials, 0);
});

test("an unread prompt, a busy line or a changed phone cannot spend a valid recovery code", async () => {
  const exchange = new Exchange(null, async () => assert.fail("A restored comparison cannot place a call"));
  let busy = false,
    waiting = false,
    restores = 0;
  const desk = new PhoneDesk(
    exchange,
    4,
    (_, emit) =>
      ({
        recoverable: () => comparison,
        working: () => busy,
        waitingForCaller: () => waiting,
        heard: () => assert.fail("Recovery must stay local"),
        speakIn: () => {},
        delivered: () => {},
        end: () => emit({ type: "ended", reason: "test" }),
        resumeComparison: () => {
          ++restores;
          emit({ type: "operator", text: "Checking prices again" });
          return true;
        },
      }) as unknown as Call,
    0,
  );
  desk.pace = WHOLE;
  const turn = (id: string, words: string, caller = phone) =>
    desk.turn({ interaction_id: id, caller, words, language: "en" });
  const code = digits(await turn("original", "save my comparison"));
  const resume = "resume my comparison " + code;
  busy = true;
  assert.match((await turn("busy", resume)).say, /Finish the current question/);
  busy = false;
  waiting = true;
  assert.match((await turn("busy", resume)).say, /Finish the current question/);
  waiting = false;
  assert.match((await turn("busy", resume, "")).say, /same mobile/);
  assert.equal((await turn("busy", resume, other)).status, "ended");
  assert.equal(restores, 0);
  assert.equal((await turn("ready", resume)).say, "Checking prices again");
  assert.equal(restores, 1);
});
