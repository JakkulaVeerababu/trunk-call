import assert from "node:assert/strict";
import { test } from "node:test";
import { Call, type CallEvent } from "../src/call.ts";
import { Exchange } from "../src/exchange.ts";
import { asksFertilizerRules, fertilizerGuide, fertilizerNotice } from "../src/operator/fertilizer.ts";
import { PhoneDesk } from "../src/phone.ts";

const page = [
  "Department of Fertilizers",
  "22 DEC 2026",
  "Framework for Fertilizer Sale (FFS)",
  "Users log in and check fertilizer stock availability. Farmers may pre-book the required fertilizers with a retailer. A successful booking gets an SMS confirmation from the selected retailer.",
].join(" ");
const response = (text = page) => new Response(text, { headers: { "content-type": "text/html" } });
const question = "ఆంధ్రప్రదేశ్‌లో మందులు కొనాలంటే ఏం చేయాలి? యూరియా కొనాలంటే కొత్త రూల్స్ ప్రకారం ఏం చేయాలో చెప్పు.";
test("farm inputs and human medicines stay separate, with one fixed public source", async () => {
  for (const [words, lang, expected] of [
    [question, "te", /ఎరువుల/],
    ["How do I buy urea under the new rules in Andhra Pradesh?", "en", /where FFS is available/],
    ["यूरिया खरीदने के नए नियम क्या हैं?", "hi", /खाद/],
  ] as const) {
    assert.ok(asksFertilizerRules(words));
    const info = await fertilizerGuide(words, lang, new AbortController().signal, async (url, options) => {
      assert.equal(String(url), fertilizerNotice);
      assert.equal(options?.method, "GET");
      assert.equal(options?.redirect, "error");
      return response();
    });
    assert.match(info!.answer, expected);
    assert.ok(info!.proof?.official);
    assert.equal(info!.proof?.quotes.length, 3);
  }
  for (const words of [
    "what is the price of urea?",
    "how much urea should I apply?",
    "how to buy urea cream",
    "ఎంత యూరియా వేయాలి?",
    "How do I buy medicine?",
    "how to buy urea and call me tomorrow",
    "Where is the nearest fertilizer dealer?",
    "how to buy urea and what is the weather?",
    "How to book a train?",
  ])
    assert.equal(asksFertilizerRules(words), false, words);
});
test("the government page can have a large form payload before the relevant notice", async () => {
  const prefix = '<input type="hidden" value="' + "x".repeat(650000) + '">';
  const result = await fertilizerGuide(question, "te", new AbortController().signal, async () =>
    response(prefix + page),
  );
  assert.ok(result?.proof);
});

test("missing, incomplete or changed official information cannot produce a verified answer", async () => {
  for (const body of [
    "not found",
    page.replace("SMS confirmation", ""),
    page.replace("22 DEC", "11 NOV"),
    "<script>" + page + "</script>",
  ]) {
    const info = await fertilizerGuide(question, "te", new AbortController().signal, async () => response(body));
    assert.equal(info?.proof, undefined);
    assert.match(info!.answer, /నిర్ధారించలేకపోయాను/);
  }
  await assert.rejects(fertilizerGuide(question, "te", AbortSignal.abort(), async () => response()));
});
test("a Telugu caller asking for urea buying rules gets the guide without a paid pharmacy lookup", async (t) => {
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: unknown) => {
    requests.push(String(url));
    return response();
  });
  const exchange = new Exchange(null, async () => assert.fail("no calls"));
  const events: CallEvent[] = [];
  let call: Call | undefined;
  const desk = new PhoneDesk(exchange, 1, (lang, emit) => {
    call = new Call(
      lang,
      (e) => {
        events.push(e);
        emit(e);
      },
      {},
      undefined,
      { silent: true, requireCallbackConsent: true },
    );
    return call;
  });
  t.after(() => call?.end("test ended", false));
  const reply = await desk.turn({ interaction_id: "test-rules", language: "Telugu", words: question });
  assert.equal(reply.status, "listening");
  assert.match(reply.say, /ఎరువుల/);
  assert.deepEqual(requests, [fertilizerNotice]);
  assert.ok(events.some((e) => e.type === "proof" && e.official && e.url === fertilizerNotice));
  assert.equal(call!.meter.rupees, 0);
});
