import { shareIn } from "../turn-taking.ts";
import { OperatorBrowser } from "./browser.ts";
import { englishLetters } from "./letters.ts";
import { label, mandiRow, marketSpelling, rupees, stateDate, VEGETABLE_HEADING, vegetableRow } from "./market-data.ts";
import type { Task, TaskResult } from "./navigator.ts";
import type { Place } from "./placenames.ts";
import { placeName, slug } from "./sites.ts";
import { sound } from "./sound.ts";
import { ageInDays } from "./spoken.ts";

/**
 * Small mandis stop reporting for months, and an old price is worse than none.
 * So for a price we first look which page near the caller is still current:
 * their own mandi, then their district, then their whole state.
 */
export const CURRENT_DAYS = 10;
/** Nothing newer anywhere: a price this old may still be told, with its date. */
export const LAST_RESORT_DAYS = 30;

/** "Dry Chillies" and "dry chilly" are both "dry chilli". */
const stem = (words: string) =>
  words
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
    .map((word) =>
      word
        .replace(/^chil+(?:y|i|ie|e)?s?$/, "chilli")
        .replace(/ies$/, "y")
        .replace(/oes$/, "o")
        .replace(/(?<=[a-z]{3})s$/, ""),
    )
    .join(" ");

/** Some tables start each row with a picture, which leaves an empty cell. */
const firstCell = (line: string) => stem(line.trim().split(/[\t₹]/)[0]!);
const hasWords = (cell: string, name: string) => ` ${cell} `.includes(` ${name} `);

/** One crop has several names, and every website picks another. */
const SAME_CROP = [
  ["brinjal", "eggplant", "aubergine"],
  ["bhindi", "okra", "ladies finger", "lady finger"],
  ["bitter gourd", "karela"],
  ["bottle gourd", "lauki"],
  ["ridge gourd", "ridgeguard", "turai", "torai"],
  ["arhar", "tur", "toor", "red gram", "pigeon pea"],
  ["groundnut", "peanut", "ground nut"],
  ["bengal gram", "chana", "chickpea"],
  ["green gram", "moong", "mung"],
  ["black gram", "urad", "urd", "urd bean"],
  ["arhar dal", "tur dal", "toor dal"],
  ["bengal gram dal", "chana dal"],
  ["green gram dal", "moong dal"],
  ["black gram dal", "urad dal"],
  ["maize", "corn"],
  ["bajra", "pearl millet"],
  ["jowar", "sorghum"],
  ["methi", "fenugreek"],
  ["cluster bean", "guar"],
  ["colocasia", "arbi", "taro"],
  ["ivy gourd", "tindora", "little gourd"],
  ["pumpkin", "kaddu"],
  ["coriander", "cilantro"],
  ["soyabean", "soybean", "soya"],
  ["capsicum", "bell pepper"],
  ["dry chilli", "red chilli", "dried chilli", "chilli red"],
  ["cumin", "jeera", "cumin seed"],
  ["paddy", "dhan"],
  ["beans", "french bean"],
  ["mustard", "sarson"],
  ["cowpea", "lobia"],
  ["elephant yam", "suran"],
  ["lemon", "lime"],
  ["castor", "castor seed"],
];
export function namesOf(item: string): string[] {
  const name = stem(item);
  if (name.length < 3) return [];
  return [...new Set([name, ...(SAME_CROP.find((group) => group.map(stem).includes(name)) ?? []).map(stem)])];
}

const FARM = new Set(
  [
    ...SAME_CROP.flat(),
    "tomato",
    "onion",
    "potato",
    "rice",
    "wheat",
    "cotton",
    "banana",
    "mango",
    "turmeric",
    "chilli",
    "garlic",
    "ginger",
    "carrot",
    "cabbage",
    "cauliflower",
    "sugarcane",
    "sesame",
    "coconut",
    "apple",
    "grapes",
    "milk",
    "egg",
  ].map(stem),
);
/** Sold by weight at a market, so its price needs a place and a unit. Earbuds need neither. */
const isFarmItem = (item: string): boolean =>
  !isShopItem(item) &&
  !/\b(?:oil|powder|juice|soap|shampoo|frother|maker|machine)\b/i.test(item) &&
  (FARM.has(stem(item)) ||
    stem(item)
      .split(" ")
      .some((word) => FARM.has(word)));

/** An alert for something from a shop: no market, no weight, only an amount in rupees. */
export const isProduct = (siteId: unknown, item: string): boolean =>
  siteId === "web" && !!item.trim() && soldAtMandi(item) && !isFarmItem(item);

/** Words a mandi adds to a crop without making it another one. */
const NO_OTHER_CROP = new Set(["whole", "common", "fresh", "local", "other"]);
/** The page's own name for a crop: "Arhar Red Gram (Whole)" is tur, but "Sweet Potato" is not potato. */
export function isCrop(cell: string, item: string): boolean {
  const names = namesOf(item);
  const said = stem(cell);
  const known = new Set(names.flatMap((name) => name.split(" ")));
  return (
    names.some((name) => hasWords(said, name)) &&
    said.split(" ").every((word) => known.has(word) || NO_OTHER_CROP.has(word))
  );
}

/** The crop of a row whose crop and grade were joined: "Tomato Hybrid". Dal, oil and green onions are sold as something else. */
export function startsWithCrop(row: string, item: string): boolean {
  const said = `${stem(row)} `;
  return namesOf(item).some(
    (name) =>
      said.startsWith(`${name} `) && !/^(?:dal|oil|cake|powder|flour|husk|green)\b/.test(said.slice(name.length + 1)),
  );
}

/** Fuel, gold and power have prices too, but no mandi and no quintal. */
export const soldAtMandi = (item: string): boolean =>
  !!item.trim() &&
  !/\b(?:petrol|diesel|gas|lpg|cng|kerosene|gold|silver|platinum|electricity|power|dollar|share|ticket|fare)\b/i.test(
    item,
  );

export const isPriceQuestion = (goal: string): boolean => /\b(price|prices|rate|rates|cost|costs|bhav)\b/i.test(goal);
/** Things with one price for all of India, which stays for weeks. Only these are certain, so nothing else counts as one. */
const SHOP =
  /\b(?:(?:smart)?phones?|mobiles?|i ?phones?|earbuds?|buds|airpods|airdopes|headphones?|earphones?|headsets?|neckbands?|laptops?|macbooks?|notebooks?|tablets?|ipads?|tvs?|televisions?|fridges?|refrigerators?|washing machines?|air conditioners?|air coolers?|geysers?|microwaves?|mixers?|grinders?|cookers?|inverters?|cameras?|printers?|monitors?|routers?|power ?banks?|chargers?|speakers?|soundbars?|smart ?watch(?:es)?|watch(?:es)?|consoles?|playstation|xbox|bikes?|motorcycles?|scooters?|scooty|cars?|bicycles?|cycles?|shoes?|oneplus|samsung|galaxy|xiaomi|redmi|realme|vivo|oppo|poco|iqoo|motorola|nokia|pixel|infinix|tecno|lava|boat|noise|jbl|sony|lenovo|asus|acer|dell|kindle)\b/i;
const NO_SHOP =
  /\b(?:fees?|fares?|tickets?|charges?|tax|rent|repairs?|service|insurance|loans?|licen[cs]es?|registration|parking|toll|recharge|plans?|tests?|scans?|second ?hand|used|shares?|stocks?)\b/i;
export const isShopItem = (item: string): boolean => SHOP.test(item) && !NO_SHOP.test(item);
export const isShopPrice = (goal: string): boolean => isPriceQuestion(goal) && isShopItem(goal);
/** "on 5 November" asks about the past, so an old date is right there. */
export const asksAboutPast = (goal: string): boolean =>
  /\b(19|20)\d{2}\b|\b(last|previous) (week|month|year)\b|\byesterday\b|\b\d{1,2}(st|nd|rd|th)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(
    goal,
  );

export const statePage = (state: string): string =>
  `https://vegetablemarketprice.com/market/${state.toLowerCase().replace(/[^a-z]/g, "")}/today`;

type Checked = Extract<TaskResult, { status: "done" }>;

/** Add our own lookup limitation after verifying the source. Do not make the
 * village name part of a statewide price claim, or a quote from the page. */
export function scopedStatePrice(result: Checked, task: Task): Checked | null {
  const first = task.places?.[0];
  const state = first?.state || task.state;
  const place = (first?.name || placeName(task.search ?? "")).trim();
  if (
    !task.item ||
    !state ||
    !place ||
    result.url !== statePage(state) ||
    !/^[a-z][a-z .'-]{1,59}$/i.test(place) ||
    hasWords(label(state), label(place)) ||
    label(place) === "india" ||
    isPriceQuestion(place) ||
    isCrop(place, task.item)
  )
    return null;
  // Preserve the caller's script when it independently matches the resolved
  // spelling. A wrong guess by the language model should not rename the place.
  const local = [task.local, ...(task.words ?? "").split(/\s+/u)].find(
    (word) => word && /^[\p{L}\p{M} ]{2,60}$/u.test(word) && sound(englishLetters(word)) === sound(place),
  );
  const specific = task.assumed ? `I understood the place as ${task.assumed}. ` : "";
  return {
    ...result,
    ...(task.assumed ? { assumed: task.assumed } : {}),
    priceGap: { place, state, item: task.item, ...(local ? { local } : {}) },
    answer: `${specific}I couldn't verify a local price for ${place}. ${result.answer}`,
  };
}

const vegetables: Record<string, Record<string, string>> = {
  te: {
    brinjal: "వంకాయ",
    tomato: "టమాటా",
    onion: "ఉల్లిపాయ",
    potato: "బంగాళాదుంప",
    bhindi: "బెండకాయ",
    cabbage: "క్యాబేజీ",
    carrot: "క్యారెట్",
    ginger: "అల్లం",
    garlic: "వెల్లుల్లి",
  },
  hi: {
    brinjal: "बैंगन",
    tomato: "टमाटर",
    onion: "प्याज़",
    potato: "आलू",
    bhindi: "भिंडी",
    cabbage: "पत्तागोभी",
    carrot: "गाजर",
    ginger: "अदरक",
    garlic: "लहसुन",
  },
  ta: { brinjal: "கத்திரிக்காய்", tomato: "தக்காளி", onion: "வெங்காயம்", potato: "உருளைக்கிழங்கு" },
  kn: { brinjal: "ಬದನೆಕಾಯಿ", tomato: "ಟೊಮೇಟೊ", onion: "ಈರುಳ್ಳಿ", potato: "ಆಲೂಗಡ್ಡೆ" },
  ml: { brinjal: "വഴുതനങ്ങ", tomato: "തക്കാളി", onion: "സവാള", potato: "ഉരുളക്കിഴങ്ങ്" },
  mr: { brinjal: "वांगी", tomato: "टोमॅटो", onion: "कांदा", potato: "बटाटा" },
  gu: { brinjal: "રીંગણ", tomato: "ટામેટાં", onion: "ડુંગળી", potato: "બટાકા" },
  bn: { brinjal: "বেগুন", tomato: "টমেটো", onion: "পেঁয়াজ", potato: "আলু" },
  pa: { brinjal: "ਬੈਂਗਣ", tomato: "ਟਮਾਟਰ", onion: "ਪਿਆਜ਼", potato: "ਆਲੂ" },
  od: { brinjal: "ବାଇଗଣ", tomato: "ଟମାଟୋ", onion: "ପିଆଜ", potato: "ଆଳୁ" },
};

/** Read common verified rows directly. The missing local price, scope,
 * size and any assumed location must survive even a short paraphrase. */
export function statePriceWords(result: Checked, lang: string): string | null {
  const gap = result.priceGap;
  if (!gap || result.url !== statePage(gap.state)) return null;
  if (lang === "en") return result.answer + " Source, " + result.site + ".";
  const names = namesOf(gap.item);
  const crop = names.map((name) => vegetables[lang]?.[name]).find(Boolean);
  const body = result.quotes.join("\n");
  const table = stateTable(body, gap.state);
  const row = table?.rows[0];
  if (!crop || !table || table.rows.length !== 1 || !row) return null;
  const bigOnion = /^(?:onion (?:big|large)|(?:big|large) onion)$/.test(stem(row.item));
  if (!names.includes(stem(row.item)) && !bigOnion) return null;
  const shop = !/usual market price/i.test(result.answer);
  const expected = statePriceAnswer(gap.item, body, gap.state, shop ? "retail" : "", undefined, true);
  if (!expected || !result.answer.endsWith(expected.answer)) return null;
  const place = gap.local && shareIn(gap.local, lang) === 1 ? gap.local : gap.place;
  const day = new Date(table.iso).toLocaleDateString(lang === "od" ? "or-IN" : lang + "-IN", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  const state = gap.state;
  const market = rupees(row.market),
    low = rupees(row.low),
    high = rupees(row.high);
  const assumed = result.assumed;
  switch (lang) {
    case "kn": {
      const note = assumed ? `ಸ್ಥಳವನ್ನು ${assumed} ಎಂದು ತಿಳಿದುಕೊಂಡಿದ್ದೇನೆ. ` : "";
      const quote = shop ? "" : `ಮಾರುಕಟ್ಟೆ ಬೆಲೆ ${market}. `;
      return `${note}${place} ಸ್ಥಳೀಯ ಬೆಲೆಯನ್ನು ಖಚಿತಪಡಿಸಲು ಆಗಲಿಲ್ಲ. Vegetable Market Price ಪ್ರಕಾರ ${day} ರಂದು ${state} ರಾಜ್ಯದಲ್ಲಿ ${bigOnion ? "ದೊಡ್ಡ " : ""}${crop} ಪ್ರತಿ ಕಿಲೋಗೆ ${quote}ಚಿಲ್ಲರೆ ಬೆಲೆ ${low} ರಿಂದ ${high}.`;
    }
    case "pa": {
      const note = assumed ? `ਮੈਂ ਥਾਂ ${assumed} ਸਮਝੀ ਹੈ। ` : "";
      const quote = shop ? "" : `ਬਾਜ਼ਾਰ ਭਾਅ ${market} ਸੀ। `;
      return `${note}${place} ਦਾ ਸਥਾਨਕ ਭਾਅ ਪੱਕਾ ਨਹੀਂ ਹੋ ਸਕਿਆ। Vegetable Market Price ਅਨੁਸਾਰ ${day} ਨੂੰ ${state} ਰਾਜ ਵਿੱਚ ${bigOnion ? "ਵੱਡੇ " : ""}${crop} ਦਾ ਪ੍ਰਤੀ ਕਿਲੋ ${quote}ਪਰਚੂਨ ਭਾਅ ${low} ਤੋਂ ${high} ਸੀ।`;
    }
    case "te": {
      const area = state === "Andhra Pradesh" ? "ఆంధ్రప్రదేశ్" : state === "Telangana" ? "తెలంగాణ" : state;
      const note = assumed ? `మీరు చెప్పిన ఊరు ${assumed} అని అర్థం చేసుకున్నాను. ` : "";
      const quote = shop ? "" : `సగటు మార్కెట్ ధర ${market}. `;
      return `${note}${place}లో ${crop} ధరను నిర్ధారించలేకపోయాను. Vegetable Market Price ప్రకారం ${day}న ${area} రాష్ట్రవ్యాప్తంగా కిలో ${bigOnion ? "పెద్ద " : ""}${crop} ${quote}దుకాణాల్లో ${low} నుంచి ${high} వరకు.`;
    }
    case "hi": {
      const area = state === "Andhra Pradesh" ? "आंध्र प्रदेश" : state === "Telangana" ? "तेलंगाना" : state;
      const note = assumed ? `मैंने जगह का नाम ${assumed} समझा। ` : "";
      const quote = shop ? "" : `औसत बाज़ार भाव ${market} और `;
      return `${note}${place} में ${crop} का स्थानीय भाव पक्का नहीं हो सका। Vegetable Market Price के अनुसार ${day} को पूरे ${area} में प्रति किलो ${bigOnion ? "बड़े " : ""}${crop} का ${quote}खुदरा भाव ${low} से ${high} था।`;
    }
    case "ml": {
      const note = assumed ? `സ്ഥലം ${assumed} എന്നാണ് മനസ്സിലാക്കിയത്. ` : "";
      const quote = shop ? "" : `സാധാരണ വിപണി വില ${market}. `;
      return `${note}${place} എന്ന സ്ഥലത്തെ പ്രാദേശിക വില സ്ഥിരീകരിക്കാനായില്ല. Vegetable Market Price അനുസരിച്ച് ${day} ന് ${state} സംസ്ഥാനത്ത് ${bigOnion ? "വലിയ " : ""}${crop} കിലോയ്ക്ക് ${quote}ചില്ലറ വില ${low} മുതൽ ${high} വരെ.`;
    }
    case "bn": {
      const note = assumed ? `জায়গাটির নাম ${assumed} বলে বুঝেছি। ` : "";
      const quote = shop ? "" : `সাধারণ বাজারদর ${market}, `;
      return `${note}${place} এলাকার স্থানীয় দাম নিশ্চিত করা যায়নি। Vegetable Market Price অনুযায়ী ${day} তারিখে গোটা ${state} রাজ্যে ${bigOnion ? "বড় " : ""}${crop} প্রতি কেজিতে ${quote}খুচরো দাম ${low} থেকে ${high}।`;
    }
    case "ta": {
      const note = assumed ? `இடத்தை ${assumed} என்று புரிந்துகொண்டேன். ` : "";
      const quote = shop ? "" : `வழக்கமான சந்தை விலை ${market}. `;
      return `${note}${place} பகுதியில் உள்ளூர் விலையை உறுதிப்படுத்த முடியவில்லை. Vegetable Market Price தகவல்படி ${day} அன்று ${state} மாநிலம் முழுவதும் ${bigOnion ? "பெரிய " : ""}${crop} ஒரு கிலோவுக்கு ${quote}சில்லறை விலை ${low} முதல் ${high} வரை.`;
    }
    case "mr": {
      const note = assumed ? `तुम्ही सांगितलेले ठिकाण ${assumed} असे समजले. ` : "";
      const quote = shop ? "" : `साधारण बाजारभाव ${market} आणि `;
      return `${note}${place} येथील स्थानिक भावाची खात्री करता आली नाही. Vegetable Market Price नुसार ${day} रोजी संपूर्ण ${state} राज्यात ${bigOnion ? "मोठा " : ""}${crop} प्रति किलो ${quote}किरकोळ भाव ${low} ते ${high} होता.`;
    }
    case "gu": {
      const note = assumed ? `મેં સ્થળનું નામ ${assumed} સમજ્યું છે. ` : "";
      const quote = shop ? "" : `સામાન્ય બજાર ભાવ ${market} અને `;
      return `${note}${place} નો સ્થાનિક ભાવ ચકાસી શકાયો નથી. Vegetable Market Price અનુસાર ${day} ના રોજ સમગ્ર ${state} રાજ્યમાં ${bigOnion ? "મોટી " : ""}${crop} પ્રતિ કિલો ${quote}છૂટક ભાવ ${low} થી ${high} હતો.`;
    }
    case "od": {
      const note = assumed ? `ମୁଁ ସ୍ଥାନର ନାମ ${assumed} ବୋଲି ବୁଝିଲି। ` : "";
      const quote = shop ? "" : `ସାଧାରଣ ବଜାର ଦର ${market} ଓ `;
      return `${note}${place} ର ସ୍ଥାନୀୟ ଦର ନିଶ୍ଚିତ କରିପାରିଲି ନାହିଁ। Vegetable Market Price ଅନୁସାରେ ${day} ରେ ସମଗ୍ର ${state} ରାଜ୍ୟରେ ${bigOnion ? "ବଡ଼ " : ""}${crop} କିଲୋ ପିଛା ${quote}ଖୁଚୁରା ଦର ${low} ରୁ ${high} ଥିଲା।`;
    }
    default:
      return null;
  }
}

/** A shop's range and what a farmer gets at a mandi are different prices. */
export const retail = (goal: string) => /\b(?:retail|shops?|stores?|consumer price)\b/i.test(goal);
export const wholesale = (goal: string) => /\b(?:mandi|wholesale|modal|quintals?|apmc)\b/i.test(goal);

/** Verify the date of the actual quote, even if another day is mentioned in the source header. */
export function priceScopeProblem(
  goal: string,
  answer: string,
  quotes: string[],
  url: string,
  state = "",
  now = new Date(),
  localName = "",
): string | null {
  if (asksAboutPast(goal)) return null;
  const local = /^https:\/\/(?:www\.)?mandibhavindia\.in\/en\/mandi\//i.test(url);
  const statewide = /^https:\/\/(?:www\.)?vegetablemarketprice\.com\/market\//i.test(url);
  if (!local && !statewide) return null;
  if (local && (retail(goal) || /\bretail\b/i.test(answer)))
    return "A mandi table does not show the price a shop charges. Look for the retail range.";
  if (statewide && (wholesale(goal) || /\b(?:mandi|wholesale|modal)\b/i.test(answer)))
    return "The state estimate is not a wholesale mandi quote. Find the requested market's own price.";
  if (statewide && retail(goal) && !/\bretail\b/i.test(answer))
    return "Give the shop's retail range, not the market column.";
  if (state) {
    const path = new URL(url).pathname;
    if (local ? !path.startsWith(`/en/mandi/${slug(state)}/`) : path !== new URL(statePage(state)).pathname)
      return `Find a price in ${state}, not a different state.`;
    if (
      statewide &&
      label(localName) &&
      !hasWords(label(state), label(localName)) &&
      hasWords(label(answer), label(localName))
    ) {
      return "Use only the state and its estimate. The operator will explain that the local price is unverified.";
    }
    // The state title can share its line with a menu, so the URL and answer must agree even then.
    if (
      statewide &&
      (!hasWords(label(answer), label(state)) || !/\b(?:usual|state|statewide|across|general|average)\b/i.test(answer))
    )
      return `Identify the quote as the usual price for ${state} state.`;
  }
  const dates = new Set(quotes.map((line) => (local ? mandiRow(line)?.date : stateDate(line))).filter(Boolean));
  const [day] = dates;
  if (!day || dates.size !== 1) return "Quote a single dated price row, including the source date.";
  const age = ageInDays(day, now);
  if (age === null || age < 0 || age > CURRENT_DAYS) return "Use a recent dated row, never a future or stale price.";
  if (ageInDays(answer, now) !== age || (age > 0 && /\btoday\b/i.test(answer)))
    return `Give the date on the price row, ${day}. Never call an earlier price today's.`;
  return null;
}

/** A district's table names the actual selling market. Only use a unique
 * dated quote, and keep the district and the market separate in the reply. */
export function districtPriceAnswer(
  text: string,
  url: string,
  place: Place,
  item: string,
  goal: string,
  now = new Date(),
) {
  if (
    !place.state ||
    !place.district ||
    label(place.name) !== label(place.district) ||
    url !== "https://mandibhavindia.in/en/mandi/" + slug(place.state) + "/" + slug(place.district) ||
    !isPriceQuestion(goal) ||
    retail(goal) ||
    asksAboutPast(goal) ||
    /\b(?:and|versus|compare|or|small|large|big|green|red|white|grade|variety|organic|average|trend|tomorrow|week)\b|\d/i.test(
      goal,
    )
  )
    return null;
  const crop = ["Onion", "Brinjal", "Tomato", "Potato"].find((name) => label(item) === label(name));
  if (!crop || !hasWords(label(goal), label(crop))) return null;
  const lines = text.split(/\r?\n/).map((line) => line.trim());
  const title = lines.find((line) => label(line) === label(place.district + " Mandi Bhav Today"));
  const heading = lines.find((line) => /^Commodity\tMarket\tVariety \/ Grade\tMin\tMax\tModal\tDate$/i.test(line));
  const units = lines.find((line) => /^All rates in ₹\/quintal \(100 kg\)\.?$/i.test(line));
  if (!title || !heading || !units || lines.indexOf(title) >= lines.indexOf(heading)) return null;
  const table = lines.slice(lines.indexOf(heading) + 1, lines.indexOf(units));
  const matches = table.filter((line) => line.split("\t")[0] === crop);
  if (matches.length !== 1) return null;
  const cells = matches[0]!.split("\t");
  const market = cells[1],
    grade = cells[2];
  if (
    cells.length !== 7 ||
    !market ||
    !grade ||
    !/^[A-Z][a-zA-Z -]{1,42}$/.test(market) ||
    !/^[A-Za-z][A-Za-z .·-]{0,32}$/.test(grade)
  )
    return null;
  const row = mandiRow(matches[0]!);
  if (!row) return null;
  const age = ageInDays(row.date, now);
  if (age === null || age < 0 || age > CURRENT_DAYS) return null;
  const date = new Date(row.date).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return {
    answer:
      crop +
      " (" +
      grade +
      ") at " +
      market +
      " mandi in " +
      place.district +
      " district on " +
      date +
      " was " +
      rupees(row.min) +
      "–" +
      rupees(row.max) +
      " per quintal, with a modal price of " +
      rupees(row.modal) +
      ".",
    quotes: [row.row, heading.replaceAll("\t", " "), title, units],
  };
}

/** The age in days of the newest line about this crop, or null if there is none. */
export function newestAge(pageText: string, item: string, now = new Date()): number | null {
  let newest: number | null = null;
  for (const line of pageText.split("\n")) {
    if (!/\d/.test(line) || !startsWithCrop(firstCell(line), item)) continue;
    const age = ageInDays(line, now);
    if (age !== null && age >= 0 && (newest === null || age < newest)) newest = age;
  }
  return newest;
}

export interface PricePage {
  url: string;
  note: string;
  /** The page, still open, so it is not loaded twice. */
  browser?: OperatorBrowser;
}

interface Opened {
  text: string;
  browser?: OperatorBrowser;
}
type Open = (url: string, good: (text: string) => boolean) => Promise<Opened>;

const openPage: Open = async (url, good) => {
  const browser = await OperatorBrowser.open();
  try {
    return { text: await browser.openUntil(url, good, 20_000), browser };
  } catch (error) {
    await browser.close();
    throw error;
  }
};

/** How long a nearer market may take when a price from further away is ready. */
const NEARER_MS = 5500;

/** Opens the three pages side by side and takes the nearest one that is current, without waiting for the rest. */
export async function currentPricePage(
  place: Place,
  item: string,
  open: Open = openPage,
  now = new Date(),
  goal = "",
): Promise<PricePage | null> {
  const names = namesOf(item);
  if (!names.length) return null;
  const mandis = "https://mandibhavindia.in/en/mandi";
  const district = `${mandis}/${slug(place.state)}/${slug(place.district)}`;
  const fresh = (text: string) => {
    const age = newestAge(text, item, now);
    return age !== null && age <= CURRENT_DAYS;
  };
  const choices: { url: string; note: string; good: (text: string) => boolean }[] = [
    {
      url: `${district}/${slug(marketSpelling(place.name, place.district, place.state))}`,
      note: `This is the mandi of ${place.name}. Give the newest modal price for ${item} with the grade, date and unit. Quote the complete row, the mandi heading, the Min Max Modal Date headings and the line saying ₹ per quintal.`,
      good: fresh,
    },
    {
      url: district,
      note: `${place.name} has no current price of its own for ${item}, so say that. This page has ${place.district} district. Give the newest price for ${item} and name the mandi it is from.`,
      good: fresh,
    },
    {
      url: statePage(place.state),
      note: `This is the usual price in ${place.state}, not a local quote. Use the row called ${item}, not another kind of it. If there are only rows by size, use the big one and say so. Give the date, the state and the unit. The first column is the market price. The second is the shop's retail range. ${retail(goal) ? "Give only the retail range." : "Give both prices with their labels."}`,
      good: (text) => listsCrop(item, text, place.state, now),
    },
  ];
  // Without a district only the state's page can be found.
  if (wholesale(goal)) choices.pop();
  if (!place.district || retail(goal)) choices.splice(0, 2);
  const pages = choices.map((choice) => open(choice.url, choice.good).catch((): Opened => ({ text: "" })));
  // A nearer market is better, but not worth a long wait once a price of the state is ready.
  const began = Date.now();
  let found = -1;
  for (const [index, choice] of choices.entries()) {
    const later = Promise.any(
      choices
        .slice(index + 1)
        .map(async (other, step) => other.good((await pages[index + 1 + step]!).text) || Promise.reject()),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tired = later.then(
      () =>
        new Promise<null>(
          (resolve) => (timer = setTimeout(() => resolve(null), Math.max(0, began + NEARER_MS - Date.now())).unref()),
        ),
      () => new Promise<null>(() => {}),
    );
    const page = await Promise.race([pages[index]!, tired]);
    clearTimeout(timer);
    if (page && choice.good(page.text)) {
      found = index;
      break;
    }
  }
  pages.forEach((page, index) => {
    if (index !== found) void page.then(({ browser }) => browser?.close());
  });
  if (found < 0) return null;
  const { browser } = await pages[found]!;
  return { url: choices[found]!.url, note: choices[found]!.note, ...(browser ? { browser } : {}) };
}

/** "Rajasthan today's Vegetable Price", without the menu that follows it on the same line. */
const STATE_TITLE = /^([A-Z][A-Za-z ]{2,44}) today['’]s vegetable price(?= ?\||$)/i;

/** Select and read against the same state, heading and date. Never combine two price tables. */
function stateTable(text: string, expectedState: string, now?: Date) {
  const lines = text.split("\n").map((line) => line.replace(/\s+/g, " ").trim());
  const titles = lines.map((line) => STATE_TITLE.exec(line)).filter((title) => title !== null);
  const title = titles[0];
  const heading = lines.find((line) => VEGETABLE_HEADING.test(line) && line.length < 80);
  const dates = lines.filter((line) => !!stateDate(line));
  const day = dates[0];
  if (!title || !heading || !day || new Set(dates.map(stateDate)).size !== 1) return null;
  const state = title[1]!;
  if (titles.some((other) => label(other[1]!) !== label(state))) return null;
  if (expectedState && label(state) !== label(expectedState)) return null;
  const iso = stateDate(day)!;
  const age = ageInDays(iso, now);
  if (now && (age === null || age < 0 || age > CURRENT_DAYS)) return null;
  return { title: title[0], state, heading, day, iso, rows: lines.map(vegetableRow).filter((row) => row !== null) };
}

/** Allow the source's size labels. A sweet potato, potato powder and green onion are different products. */
function listsCrop(item: string, text: string, state: string, now: Date): boolean {
  const table = stateTable(text, state, now);
  if (!table) return false;
  const names = namesOf(item);
  return table.rows.some((row) => {
    const crop = stem(row.item);
    return (
      names.includes(crop) ||
      names.includes(crop.replace(/^(?:big|large|medium|small) | (?:big|large|medium|small)$/, ""))
    );
  });
}

/** The state's usual price of one vegetable, word for word from its row. No model has to copy the columns. */
export function statePriceAnswer(
  item: string,
  text: string,
  expectedState = "",
  goal = "",
  now?: Date,
  allowLarge = false,
): { answer: string; quotes: string[] } | null {
  const table = stateTable(text, expectedState, now);
  if (!table || wholesale(goal)) return null;
  const { title, state, heading, day, iso } = table;
  const names = namesOf(item);
  // Only a general question can use the clearly labelled large-size fallback.
  // A caller who asks for a smaller variety or a specific grade must never get it.
  let rows = table.rows.filter((row) => names.includes(stem(row.item)));
  if (!rows.length && allowLarge && !/\b(?:small|medium|green|pearl|shallots?|grade|variety)\b/i.test(goal)) {
    rows = table.rows.filter((row) =>
      names.some((name) =>
        ["big", "large"].some((size) => [name + " " + size, size + " " + name].includes(stem(row.item))),
      ),
    );
    if (rows.length === 1) item = rows[0]!.item;
  }
  const [row] = rows;
  if (!row || rows.length !== 1) return null;
  const when = new Date(iso).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const range = `${rupees(row.low)} to ${rupees(row.high)} per kg`;
  return {
    answer: retail(goal)
      ? `On ${when}, the usual retail price of ${item} in ${state} state was ${range}.`
      : `On ${when}, the usual market price of ${item} in ${state} state is ${rupees(row.market)} per kg. The retail price in shops is ${range}.`,
    quotes: [title, day, heading, row.row],
  };
}

const QUINTAL = "\\s*(?:rupees\\s*)?(?:per|a|/)\\s*quintal";
const AMOUNT = "(\\d+(?:\\.\\d+)?)";
const USUAL = "(?:modal|average|usual)[^₹\\d.]{0,30}";
/** "₹1,000 to ₹2,000 per quintal (modal ₹1,500)": there the word belongs to the number after it. */
const NO_OWN = "(?!(?: price| rate)?[\\s:]*(?:is |of |at |was )?(?:₹|rs\\.?)?\\s?\\d)";
/** Where the usual price stands. A bare number counts only with its unit, because "modal price on 25 December" is a day. */
const USUAL_PRICE = [
  new RegExp(`(?:₹|\\brs\\.?)\\s?${AMOUNT}${QUINTAL}\\s*\\(?(?:the )?(?:modal|average|usual)\\b${NO_OWN}`, "i"),
  new RegExp(`(?:₹|\\brs\\.?)\\s?${AMOUNT}\\s*\\(?(?:modal|average|usual)\\b${NO_OWN}`, "i"),
  new RegExp(`${USUAL}(?:₹|\\brs\\.?)\\s?${AMOUNT}`, "i"),
  new RegExp(`${USUAL}${AMOUNT}(?:\\s*rupees\\b|${QUINTAL})`, "i"),
  new RegExp(`(?:₹|\\brs\\.?)\\s?${AMOUNT}${QUINTAL}`, "i"),
  new RegExp(`${AMOUNT}\\s*rupees\\s*(?:per|a|/)\\s*quintal`, "i"),
];

/** Callers think in kilos. The conversion is done here, not by a model. */
export function withKilos(answer: string): string {
  if (/\b(kg|kilo)/i.test(answer) || !/quintal/i.test(answer)) return answer;
  const plain = answer.replace(/(\d),(?=\d)/g, "$1");
  const usual = USUAL_PRICE.map((where) => where.exec(plain)).find(Boolean);
  const perKilo = usual ? Number(usual[1]) / 100 : 0;
  if (!perKilo) return answer;
  return `${answer.trim().replace(/[^.]$/, "$&.")} That is about ₹${perKilo >= 10 ? Math.round(perKilo) : Number(perKilo.toFixed(1))} per kg.`;
}
