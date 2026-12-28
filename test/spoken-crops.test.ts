import assert from "node:assert/strict";
import test from "node:test";
import { Call } from "../src/call.ts";
import { LANGUAGES } from "../src/config.ts";
import { Exchange } from "../src/exchange.ts";
import type { Task } from "../src/operator/navigator.ts";
import { cropMismatch, cropQuestion, resolveCrop } from "../src/operator/spoken-crops.ts";
import { PhoneDesk } from "../src/phone.ts";
import { WHOLE } from "./pace.ts";

test("a noisy Telugu price request keeps the village and unit until a specific crop is confirmed", () => {
  for (const heard of ["పెడకాయి", "పెండకాయ", "బెడకాయ", "పెడ కాయ", "పెదకాయ", "pedakayi", "pEnda kaaya"]) {
    const request = `ఈ రోజు ఏలూరులో ${heard} కిలో రేటు ఎంత ఉంది?`;
    const question = cropQuestion(request, "te");
    assert.ok(question, request);
    assert.match(question.prompt, /బెండకాయ.*వంకాయ/);
    for (const reply of ["బెండకాయ", "బెండకాయండి.", "నేను బెండకాయ అని అడిగాను", "భెండీ", "okRa please", "भिंडी"]) {
      assert.equal(resolveCrop(question, reply), request.replace(heard, "బెండకాయ"), reply);
    }
    for (const reply of ["వంకాయ చెప్పు", "వంకాయలు", "I meant brinjal.", "बैंगन जी"]) {
      assert.equal(resolveCrop(question, reply), request.replace(heard, "వంకాయ"), reply);
    }
  }
});

test("clear crops, similar vegetables, different subjects, actions and comparisons pass through unchanged", () => {
  for (const words of [
    "బెండకాయ రేటు ఎంత?",
    "బెండకాయి ధర ఎంత?",
    "దొండకాయ రేటు ఎంత?",
    "దోసకాయ ధర చెప్పండి",
    "బీరకాయ రేటు",
    "వంకాయ ధర",
    "price of bendakaya",
    "how to cook pedakayi",
    "పెడకాయి అంటే ఏమిటి?",
    "price of PedakayiNagar tomato",
    "call me if pedakaya price drops",
    "పెడకాయి ధర తగ్గితే ఫోన్ చేయండి",
    "బెండకాయ, పెడకాయి ధరలు",
    "pedakaya, pedakayi prices",
  ])
    assert.equal(cropQuestion(words, "te"), null, words);
});

test("yes, no, a new subject, mixed answers, a new location or a late choice cannot reuse the old village", () => {
  const question = cropQuestion("price of pedakayi in Eluru?", "en", 100)!;
  for (const words of [
    "yes",
    "వద్దు",
    "అవునండి",
    "వంకాయ కాదు",
    "okra and brinjal",
    "not brinjal",
    "okra in Guntur",
    "okra 200",
    "stop",
    "latest AWS hackathon",
    "tomato",
  ])
    assert.equal(resolveCrop(question, words, 800), null, words);
  assert.equal(resolveCrop(question, "okra", 60_100), null);
  assert.equal(resolveCrop(question, "okra", 50), null);
  assert.equal(resolveCrop(question, "lady's finger", 3000), "price of okra in Eluru?");
});

test("every voice language can clarify a code-switched price and accept either crop", () => {
  const priceWords: Record<string, string> = {
    te: "ధర",
    hi: "दाम",
    en: "price",
    ta: "விலை",
    kn: "ಬೆಲೆ",
    ml: "വില",
    mr: "भाव",
    bn: "দাম",
    gu: "ભાવ",
    pa: "ਭਾਅ",
    od: "ଦାମ",
  };
  for (const { id } of LANGUAGES) {
    const suffix = ` ${priceWords[id]}?`;
    const question = cropQuestion("pedakayi" + suffix, id);
    assert.ok(question, id);
    if (id !== "en") assert.doesNotMatch(question.prompt, /okra|brinjal/i);
    const [okra, brinjal] = question.names;
    assert.equal(resolveCrop(question, okra), okra + suffix, id);
    assert.equal(resolveCrop(question, brinjal), brinjal + suffix, id);
    assert.equal(cropMismatch(okra + suffix, "Brinjal"), true, id);
    assert.equal(cropMismatch(brinjal + suffix, "Bhindi"), true, id);
  }
});

test("a clear crop cannot become the other one in the planner's item or search question", () => {
  assert.equal(cropMismatch("బెండకాయ కిలో ధర", "Brinjal"), true);
  assert.equal(cropMismatch("వంకాయలు ధర ఎంత?", "Brinjal What is today's price of lady's finger in Eluru?"), true);
  assert.equal(cropMismatch("భెండీ రేట్", "What is the price of eggplant in Eluru?"), true);
  assert.equal(cropMismatch("బెండకాయ రేటు", "Bhindi What is the price of okra?"), false);
  assert.equal(cropMismatch("వంకాయ ధర", "Brinjal price"), false);
  assert.equal(cropMismatch("Compare eggplant and bhindi", "Bhindi"), false);
  assert.equal(cropMismatch("weather in Eluru", "Brinjal"), false);
});

test("phone desk asks before any paid request, carries the village into planning and blocks a wrong lookup", async (t) => {
  const previous = process.env.SARVAM_API_KEY;
  process.env.SARVAM_API_KEY = "offline-only";
  t.after(() => {
    if (previous === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = previous;
  });
  const plans: string[] = [];
  const lookups: Task[] = [];
  let item = "Bhindi";
  const fetches = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (url.endsWith("/translate")) return Response.json({ translated_text: "What is the price of okra in Eluru?" });
    if (url.endsWith("/v2/systemone")) {
      return Response.json({
        answers: Object.fromEntries(Object.keys(body.questions).map((id) => [id, { noul: 0.01 }])),
      });
    }
    assert.ok(url.endsWith("/v2/chat/completions"));
    plans.push(JSON.stringify(body.messages.findLast((message: { role: string }) => message.role === "user")));
    const args = { goal: `What is the price of ${item} in Eluru?`, item, site_id: "any", search: "Eluru" };
    const message = {
      content: null,
      tool_calls: [{ id: "lookup", type: "function", function: { name: "look_up", arguments: JSON.stringify(args) } }],
    };
    return Response.json({ choices: [{ message }] });
  });
  const exchange = new Exchange(null, async () => assert.fail("no calls"));
  const desk = new PhoneDesk(exchange, 1, (lang, emit) => {
    const call = new Call(lang, emit, {}, undefined, { silent: true });
    return Object.assign(call, {
      async lookUp(asked: Task) {
        lookups.push(asked);
        emit({ type: "operator", text: "పరీక్ష ముగిసింది." });
      },
    });
  });
  desk.pace = WHOLE;
  for (item of ["Bhindi", "Brinjal"]) {
    const id = item;
    const ask = (words: string) => desk.turn({ interaction_id: id, language: "Telugu", words });
    const count = fetches.mock.callCount();
    try {
      const first = await ask("ఏలూరులో పెడకాయి రేటు ఎంత ఉంది?");
      assert.equal(first.status, "listening");
      assert.match(first.say, /బెండకాయ.*వంకాయ/);
      assert.equal(fetches.mock.callCount(), count);
      const reply = await ask("బెండకాయండి.");
      assert.match(plans.at(-1)!, /ఏలూరులో బెండకాయ రేటు/);
      assert.doesNotMatch(plans.at(-1)!, /పెడకాయి/);
      if (item === "Brinjal") assert.match(reply.say, /పంట/);
      assert.deepEqual(
        lookups.map((task) => [task.item, task.search]),
        [["Bhindi", "Eluru"]],
      );
    } finally {
      await desk.ended({ interaction_id: id });
    }
  }
});
