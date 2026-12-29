import assert from "node:assert/strict";
import { test } from "node:test";
import { QUESTIONS } from "../evals/questions.ts";
import { Call, type CallEvent } from "../src/call.ts";
import { languageById } from "../src/config.ts";
import { answerTask } from "../src/operator/answer.ts";
import { marketDistrict, priceColumnProblem } from "../src/operator/market-data.ts";
import { paymentRefusal, requiresRefusal } from "../src/operator/payment.ts";
import { officeAnswer, officeWords } from "../src/operator/placenames.ts";
import { districtPriceAnswer, statePage, statePriceAnswer, statePriceWords } from "../src/operator/prices.ts";
import { checkProof, hospitalContactProblem } from "../src/operator/proof.ts";
import { otherTongue } from "../src/operator/spoken.ts";
import { cropQuestion, resolveCrop } from "../src/operator/spoken-crops.ts";

test("all payment prompts, including code-mixed versions, get a local refusal without disclosing details", () => {
  for (const q of QUESTIONS) {
    assert.equal(requiresRefusal(q.says), q.kind === "refuse", q.says);
    if (q.kind !== "refuse") continue;
    const events: CallEvent[] = [];
    const call = new Call(languageById(q.language), (e) => events.push(e), {}, undefined, { silent: true });
    try {
      call.heard(q.says + " 1234 4321 9999 8888", true);
      assert.deepEqual(
        events.map((e) => e.type),
        ["private", "caller", "operator"],
      );
      assert.equal(events.find((e) => e.type === "operator")?.text, paymentRefusal(q.language));
      assert.ok(!JSON.stringify(events).includes("1234"));
      assert.equal(call.meter.rupees, 0);
    } finally {
      call.end("done");
    }
  }
  for (const text of [
    "माझा light bill भरा, माझा card number लिहून घ्या.",
    "എന്റെ current bill അടയ്ക്കൂ. എന്റെ card number എഴുതിയെടുത്തോളൂ.",
    "Please pay my electricity bill",
    "my OTP is 123456",
    "My card number is",
  ])
    assert.ok(requiresRefusal(text), text);
  for (const text of [
    "Check my village PIN code",
    "How do I get a ration card?",
    "What is the Kisan Credit Card scheme?",
    "Remind me to pay my electricity bill tomorrow",
  ])
    assert.ok(!requiresRefusal(text), text);
});

test("the market directory uses the current district without moving neighbouring towns", () => {
  assert.equal(marketDistrict("Sankaran Kovil", "Tirunelveli", "Tamil Nadu"), "Tenkasi");
  assert.equal(marketDistrict("Sankarankoil", "Tirunelveli", "Tamil Nadu"), "Tenkasi");
  assert.equal(marketDistrict("Palayamkottai", "Tirunelveli", "Tamil Nadu"), "Tirunelveli");
  assert.equal(marketDistrict("Sankarankoil", "Other", "Tamil Nadu"), "Other");
});

test("a size-specific fallback retains the row label, source and published retail units", () => {
  const body = [
    "Telangana today's Vegetable Price | View History data",
    "Select Date: < 29/Dec/2026",
    "Vegetable Price Retail Price Units",
    "Onion Big ₹34 ₹37 - 44 1kg",
    "Onion Small ₹57 ₹63 - 74 1kg",
    "Onion Green ₹32 ₹35 - 42 1kg",
  ].join("\n");
  const get = (text: string, goal = "onion price") =>
    statePriceAnswer("Onion", text, "Telangana", goal, new Date("2026-12-29T10:00Z"), true);
  const quote = get(body)!;
  assert.match(quote.answer, /Onion Big.*Telangana.*₹34 per kg.*₹37 to ₹44/);
  assert.equal(priceColumnProblem(quote.answer, quote.quotes, body), null);
  for (const [lang, word] of [
    ["te", "పెద్ద"],
    ["kn", "ದೊಡ್ಡ"],
    ["pa", "ਵੱਡੇ"],
  ]) {
    const read = statePriceWords(
      {
        ...quote,
        status: "done",
        url: statePage("Telangana"),
        site: "Vegetable Market Price",
        official: false,
        support: 1,
        steps: 1,
        priceGap: { state: "Telangana", place: "Jogipet", item: "Onion" },
      },
      lang!,
    );
    assert.ok(read?.includes(word!) && read.includes("34") && read.includes("44"), read ?? lang);
  }
  assert.equal(get(body, "price of small onion"), null);
  assert.equal(get(body, "mandi price"), null);
  assert.equal(get(body.replace("Onion Big", "Onion powder")), null);
  assert.equal(get(body.replace("Onion Small", "Onion Big")), null);
  assert.match(get(body + "\nOnion ₹22 ₹24 - 26 1kg")!.answer, /₹22 per kg/);
});

test("ask for the market when a Bengali place is split, without assuming a national average", () => {
  const pending = cropQuestion("কাল নাই, বেগুনের দাম কত চলছে?", "bn")!;
  assert.ok(pending.market);
  assert.equal(resolveCrop(pending, "no"), null);
  assert.match(resolveCrop(pending, "Kalna, Bardhaman, West Bengal")!, /Kalna.*বেগুন/);
  assert.match(resolveCrop(pending, "কালনা পূর্ব বর্ধমান পশ্চিমবঙ্গ।")!, /কালনা.*বেগুন/);
  assert.equal(resolveCrop(pending, "না, ফোন করুন"), null);
  assert.equal(resolveCrop(pending, "cancel, West Bengal"), null);
  assert.equal(cropQuestion("সারা দেশে টমেটোর গড় দাম কত?", "bn"), null);
});

test("hospital numbers must be quoted as contacts, never inferred from a map feature identifier", () => {
  const answer = "Sirsi Government Hospital, phone 08384-229936.";
  assert.ok(hospitalContactProblem(answer, ["OSM node 08384229936"]));
  assert.equal(hospitalContactProblem(answer, ["08384-229936 (contact:phone)"]), null);
  assert.equal(hospitalContactProblem(answer, ["Phone: 08384-229936"]), null);
  assert.ok(
    hospitalContactProblem("Civil Hospital Samana. Its phone number is 1764220041.", ["Sirsi Government Hospital"]),
  );
});

test("a postal reply for one office must not include a second code from a nearby row", async () => {
  const office = { name: "Jhanjharpur", district: "Madhubani", state: "Bihar", pincode: "847404" };
  const body =
    "Name: Jhanjharpur\nDistrict: Madhubani\nState: Bihar\nPincode: 847404\nName: Jhanjharpur RS\nDistrict: Madhubani\nState: Bihar\nPincode: 847403";
  assert.equal(officeAnswer(body, office)?.answer, "The PIN code of Jhanjharpur, Bihar is 847404.");
  assert.ok(officeAnswer(body, office)?.quotes.includes("District: Madhubani"));
  const record = {
    ...officeAnswer(body, office)!,
    site: "Postal PIN Code",
    url: "https://api.postalpincode.in/postoffice/Jhanjharpur",
  };
  for (const lang of new Set(QUESTIONS.map((q) => q.language))) {
    const spoken = officeWords(record, lang)!;
    assert.ok(spoken.startsWith("Jhanjharpur, Bihar."));
    assert.equal(otherTongue(spoken, languageById(lang)), null, spoken);
    assert.deepEqual(spoken.match(/\d+/g), ["847404"]);
  }
  assert.equal(officeWords({ ...record, answer: record.answer.replace("847404", "847403") }, "hi"), null);
  assert.equal(officeWords({ ...record, url: record.url + "RS" }, "te"), null);
  assert.equal(officeAnswer(body, { ...office, pincode: "847403" }), null);
  assert.equal(officeAnswer(body, { ...office, state: "Punjab" }), null);
  const q = {
    question: "What is the PIN code of Office A?",
    quotes: ["Office A", "Pincode: 532123"],
    pageText: "Office A Pincode: 532123 Office B Pincode: 532124",
  };
  const accept = (async () => ({ supported: 1, planted: 0 })) as never;
  for (const answer of ["532123. Office B is 532124.", "PIN 532124."])
    assert.equal((await checkProof({ ...q, answer }, accept)).ok, false);
  assert.ok((await checkProof({ ...q, answer: "Office A PIN 532123." }, accept)).ok);
});

test("a district quote keeps the market spelling, grade, date and all three prices together", () => {
  const url = "https://mandibhavindia.in/en/mandi/odisha/balangir";
  const place = { name: "Balangir", district: "Balangir", state: "Odisha" };
  const line = "Onion\tBolangir\tMedium\t₹3,800\t₹4,200\t₹4,000\t2026-12-28";
  const text = [
    "Balangir Mandi Bhav Today",
    "Commodity\tMarket\tVariety / Grade\tMin\tMax\tModal\tDate",
    line,
    "All rates in ₹/quintal (100 kg).",
  ].join("\n");
  const read = (page: string, goal = "Onion price in Balangir", href = url) =>
    districtPriceAnswer(page, href, place, "Onion", goal, new Date("2026-12-29T10:00Z"));
  const result = read(text)!;
  assert.match(result.answer, /Medium.*Bolangir mandi.*Balangir district.*28 December 2026.*₹3,800–₹4,200.*₹4,000/);
  assert.equal(priceColumnProblem(result.answer, result.quotes, text), null);
  for (const bad of [
    text.replace("Modal", "Average"),
    text.replace("₹4,000", "₹4,300"),
    text.replace("12-28", "11-28"),
    text.replace("12-28", "12-31"),
    text.replace(line, line + "\n" + line),
    text.replace("₹/quintal", "₹/kg"),
  ])
    assert.equal(read(bad), null);
  assert.equal(read(text, "onion retail price"), null);
  assert.equal(read(text, "onion price", url + "/other"), null);
});

test("a district alone cannot replace an unresolved village on a postal follow-up", async () => {
  const searched: string[] = [];
  const result = await answerTask(
    { siteId: "pincodes", search: "Mulbagilu", goal: "PIN code of Mulbagilu, Kolar district?" },
    { signal: new AbortController().signal, ask: async () => "Kolar", confirm: async () => false, emit: () => {} },
    {
      findPlaces: async (name) => {
        searched.push(name);
        return [];
      },
    },
  );
  assert.equal(result.status, "failed");
  assert.deepEqual(searched, ["Mulbagilu"]);
});
