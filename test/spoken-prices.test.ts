import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES } from "../src/config.ts";
import { numbersOff } from "../src/operator/numbers.ts";
import { scopedStatePrice, statePage, statePriceAnswer, statePriceWords } from "../src/operator/prices.ts";
import { misspoken, otherTongue } from "../src/operator/spoken.ts";
import { marketPriceOff, marketPriceWords } from "../src/operator/spoken-prices.ts";

const tamil = {
  answer:
    "At Sankarankoil (Sankaran Kovil) Uzhavar Sandhai in Tenkasi district, onion (Bellary, local) was ₹3,500–₹5,000 per quintal, with the usual (modal) rate ₹4,250 per quintal, on 28 December 2026. That is about ₹43 per kg.",
  quotes: ["Onion Sankarankoil(Uzhavar Sandhai ) Bellary · Local ₹3,500 ₹5,000 ₹4,250 2026-12-28"],
  url: "https://mandibhavindia.in/en/mandi/tamil-nadu/tenkasi",
  site: "Mandi Bhav India",
};
const odia = {
  ...tamil,
  answer:
    "Jeypore has no current Brinjal price of its own; the newest Brinjal price in Koraput district, Odisha, is ₹2,500–₹3,000 per quintal (modal ₹2,800) from Koraput mandi on 23 December 2026. That is about ₹28 per kg.",
  quotes: ["Brinjal Koraput Brinjal · Grade A ₹2,500 ₹3,000 ₹2,800 2026-12-23"],
  url: "https://mandibhavindia.in/en/mandi/odisha/koraput",
};

test("a compound number in Tamil cannot slip through as an uncheckable price", async () => {
  const bad = "சங்கரன்கோவில் உழவர் சந்தையில் ஒரு குவிண்டால் நாலாயிரத்து ஐந்நூறு ரூபாய்ல இருந்து 5000 ரூபாய். மாடல் ரேட் 4250 ரூபாய்.";
  assert.match(numbersOff(bad, tamil.answer)!, /digits/);
  assert.match(
    (await misspoken(bad, tamil.answer, "Tamil", async () => {
      assert.fail("must reject before asking a model");
    }))!,
    /digits/,
  );
  const good = marketPriceWords(tamil, "ta")!;
  assert.match(good, /Sankarankoil.+வெங்காயம்.+குறைந்தபட்சம் ₹3,500, அதிகபட்சம் ₹5,000, அதிகம் விற்ற விலை ₹4,250.+₹43/);
  assert.equal(marketPriceOff(good, tamil.answer), null);
});

test("a district mention alone cannot stand in for the actual selling market", async () => {
  const bad = "23 ଡିସେମ୍ବର 2026 ରେ କୋରାପୁଟ ଜିଲ୍ଲାର ଜୟପୁରରେ ବାଇଗଣ ଦର କିନ୍ତଲ ପିଛା 2,500 ରୁ 3,000 ଟଙ୍କା। ମୋଡାଲ ଦର 2,800 ଟଙ୍କା।";
  assert.match(
    (await misspoken(bad, odia.answer, "Odia", async () => {
      assert.fail("must reject before asking a model");
    }))!,
    /Koraput/,
  );
  assert.equal(marketPriceOff(bad.replace("ଜୟପୁରରେ", "କୋରାପୁଟ ମଣ୍ଡିରେ"), odia.answer), null);
  assert.match(marketPriceOff("Jeypore in Koraput district at ₹2,800.", odia.answer)!, /Koraput/);
  const good = marketPriceWords(odia, "od")!;
  assert.match(good, /ସ୍ଥାନୀୟ.+Koraput ମଣ୍ଡି.+ବାଇଗଣ.+₹2,500.+₹3,000.+₹2,800.+₹28/);
  assert.doesNotMatch(good, /Jeypore|ଜୟପୁର/);
});

test("a missing mandi is not a market named No, and a named fallback still has to be spoken", () => {
  const gap = "No mandi near Dommeru has a current price. ";
  const state = "The usual price of brinjal in Andhra Pradesh state is ₹32 per kg.";
  assert.equal(marketPriceOff(state, gap + state), null);
  assert.match(
    marketPriceOff("Price ₹3,200 per quintal.", gap + "At Kovvur mandi, brinjal is ₹3,200 per quintal.")!,
    /Kovvur/,
  );
});

test("all supported voices read the actual market, crop, date and prices from a single row", () => {
  const quote = {
    ...tamil,
    answer:
      "Tomato at Hyderabad Mandi traded on 6 August 2026 at modal ₹2,310 per quintal, min ₹1,700, max ₹2,550. That is about ₹23 per kg.",
    url: "https://mandibhavindia.in/en/mandi/telangana/hyderabad/hyderabad",
    quotes: ["Tomato Hybrid ₹1,700 ₹2,550 ₹2,310 2026-08-06"],
  };
  for (const language of LANGUAGES) {
    const line = marketPriceWords(quote, language.id);
    assert.ok(line, language.english);
    assert.match(line, /Hyderabad.+Hybrid.+₹1,700.+₹2,550.+₹2,310.+₹23.+Mandi Bhav India/);
    assert.equal(otherTongue(line, language), null, line);
    assert.equal(marketPriceOff(line, quote.answer), null, line);
    assert.ok(marketPriceOff(line.replace("₹2,310", "₹2,550"), quote.answer), line);
    assert.ok(marketPriceOff(line.replace("₹1,700", "₹2,550").replace("₹2,550,", "₹2,310,"), quote.answer), line);
    assert.ok(marketPriceOff(line.replace("Hyderabad", "Warangal"), quote.answer), line);
  }
});

test("the corrected town is retained without guessing a new price column", () => {
  const assumed = "Sankarankovil in Tenkasi district";
  const result = { ...tamil, assumed, answer: "This is for " + assumed + ". " + tamil.answer };
  assert.equal(marketPriceWords(result, "ta"), marketPriceWords(tamil, "ta"));
  const district = { ...odia, answer: odia.answer.replace("Jeypore has", "Jaipur market in Koraput district has") };
  assert.match(marketPriceWords(district, "od")!, /Koraput ମଣ୍ଡି/);
});

test("unsupported or ambiguous rows stay on the checked translation path", () => {
  for (const quote of [
    { ...odia, assumed: "Jeypore" },
    { ...odia, site: "Other site" },
    { ...odia, url: odia.url.replace("mandibhavindia.in", "example.org") },
    { ...odia, quotes: [...odia.quotes, ...odia.quotes] },
    { ...odia, quotes: [odia.quotes[0]!.replace("Koraput", "Sunabeda")] },
    { ...odia, quotes: [odia.quotes[0]!.replace("Brinjal", "Potato")] },
    { ...odia, quotes: [odia.quotes[0]!.replace("2026-12-23", "2026-12-22")] },
    { ...odia, answer: odia.answer.replace("2,500", "2,600") },
    { ...odia, answer: odia.answer.replace("3,000", "3,200") },
    { ...odia, answer: odia.answer.replace("2,800", "2,700") },
    { ...odia, answer: odia.answer.replace("₹28", "₹80") },
    { ...odia, answer: odia.answer + " Elsewhere ₹50." },
  ])
    assert.equal(marketPriceWords(quote, "od"), null, JSON.stringify(quote));
});

test("a concise modal-only quote is allowed in local digits, but swapped price columns are rejected", () => {
  const right = "குறைந்தபட்சம் ௩,௫௦௦, அதிகபட்சம் ௫,௦௦௦, மாடல் விலை ௪,௨௫௦.";
  assert.equal(marketPriceOff("Sankarankoil " + right, tamil.answer), null);
  assert.equal(marketPriceOff("Sankarankoil ௪,௨௫௦", tamil.answer), null);
  assert.ok(marketPriceOff("Sankarankoil " + right.replace("௩,௫௦௦", "௪,௨௫௦"), tamil.answer));
  assert.ok(marketPriceOff("Sankarankoil min ₹3,500, max ₹4,250, modal ₹5,000.", tamil.answer));
  assert.ok(marketPriceOff("Sankarankoil ₹5,000 to ₹3,500, modal ₹4,250.", tamil.answer));
  assert.ok(marketPriceOff("Sankarankoil ₹4,500 to ₹5,000, modal ₹4,250.", tamil.answer));
  assert.equal(marketPriceOff("Meet in Delhi", "Travel via Delhi market."), null);
});

const stateQuote = (state: string, place: string, item: string, row: string, retail = false, assumed?: string) => {
  const lines = [
    state + " today's Vegetable Price",
    "Select Date: < 29/Dec/2026",
    "Vegetable Price Retail Price Units",
    row + " ₹34 ₹37 - 44 1kg",
  ];
  const verified = statePriceAnswer(item, lines.join("\n"), state, retail ? "retail" : "", undefined, true)!;
  const result = scopedStatePrice(
    {
      ...verified,
      url: statePage(state),
      status: "done",
      site: "Vegetable Market Price",
      support: 1,
      steps: 1,
      official: false,
    },
    { item, state, search: place, siteId: "mandis", goal: "price", assumed },
  );
  assert.ok(result);
  return result;
};
test("state fallbacks explicitly name the local gap and the state in Malayalam and Bengali", () => {
  const kerala = stateQuote("Kerala", "Manjeri", "Brinjal", "Brinjal");
  const bengal = stateQuote("West Bengal", "Kalna", "Brinjal", "Brinjal");
  assert.match(
    statePriceWords(kerala, "ml")!,
    /^Manjeri.+പ്രാദേശിക വില സ്ഥിരീകരിക്കാനായില്ല.+Kerala സംസ്ഥാനത്ത് വഴുതനങ്ങ.+₹34.+₹37.+₹44/,
  );
  assert.match(statePriceWords(bengal, "bn")!, /^Kalna.+স্থানীয় দাম নিশ্চিত করা যায়নি.+West Bengal রাজ্যে বেগুন.+₹34.+₹37.+₹44/);
  assert.equal(statePriceWords({ ...bengal, priceGap: { ...bengal.priceGap!, state: "Kerala" } }, "bn"), null);
  assert.equal(statePriceWords({ ...kerala, answer: kerala.answer.replace("₹37", "₹35") }, "ml"), null);
});

test("large onion size, state, exact retail range and place assumptions survive all eleven languages", () => {
  const labels: Record<string, string> = {
    hi: "बड़े प्याज़",
    te: "పెద్ద ఉల్లిపాయ",
    kn: "ದೊಡ್ಡ ಈರುಳ್ಳಿ",
    ta: "பெரிய வெங்காயம்",
    ml: "വലിയ സവാള",
    pa: "ਵੱਡੇ ਪਿਆਜ਼",
    bn: "বড় পেঁয়াজ",
    mr: "मोठा कांदा",
    od: "ବଡ଼ ପିଆଜ",
    gu: "મોટી ડુંગળી",
    en: "Onion Big",
  };
  for (const retail of [false, true]) {
    const assumed = "Jogipet in Medak district";
    const result = stateQuote("Telangana", "Jogipet", "Onion", "Onion Big", retail, assumed);
    for (const lang of LANGUAGES) {
      const words = statePriceWords(result, lang.id);
      assert.ok(words, lang.english);
      assert.ok(words.includes(assumed) && words.indexOf(assumed) < words.indexOf("₹"), words);
      assert.ok(words.includes(labels[lang.id]!), words);
      assert.match(words, /Telangana|తెలంగాణ|तेलंगाना/);
      assert.equal(words.includes("₹34"), !retail, words);
      assert.match(words, /₹37.+₹44/);
      assert.equal(otherTongue(words, lang), null, words);
    }
  }
});
