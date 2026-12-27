import type { Evidence } from "../evidence.ts";
import { inIndia, isoDay } from "../when.ts";
import { forecastAnswer, forecastPage } from "./forecast.ts";
import { rupeeValue, utterance } from "./market-turn.ts";
import { type Comparison, type ComparisonResult, current, netKey, proceeds, type QuoteBook } from "./markets.ts";
import { type Pickup, pickupValue, validPickup } from "./offer.ts";
import type { Place } from "./placenames.ts";
import { sound } from "./sound.ts";

/** The six digits identify a public bulletin. Pickup terms come from the confirmed call, never the draft. */
type Conditions = { market: string; minimum: number; maxRain: number; eitherWay: boolean };
export interface Briefing {
  time: string;
  weather: boolean;
  pin?: string;
  grade: string;
  days?: 3;
  filter?: Conditions & { pickup: Pickup };
}
type Selection = Omit<Briefing, "grade" | "filter"> & { filter?: Conditions };
export type BriefingTurn = Selection | "cancel" | "help";

export function planNow(words: string) {
  const text = words
    .trim()
    .toLowerCase()
    .replace(/[.!?।]+$/u, "")
    .replace(/[०-९౦-౯]/gu, (d) => String(d.charCodeAt(0) - (d >= "౦" ? 0xc66 : 0x966)))
    .replace(/\s+/g, " ");
  const command =
    /^(?:(?:my )?farm plan(?: now)?|ఇప్పుడు పంట ప్రణాళిక|आज की खेती की योजना)( with weather| వాతావరణం| मौसम)?(?: (?:and |with )?(?:trucks?|లారీలు|ट्रक) (\d(?:[ -]?\d){5}))?$/u.exec(
      text,
    );
  if (!command) return null;
  return { weather: !!command[1], pin: command[2]?.replace(/[ -]/g, "") };
}

const spokenHours = [
  ["seven", "ఏడు", "ఏడూ", "సాత్", "సెవెన్", "edu", "yedu", "सात"],
  ["eight", "ఎనిమిది", "ఎయిట్", "enimidi", "आठ"],
  ["nine", "తొమ్మిది", "నైన్", "tommidi", "नौ"],
  ["ten", "పది", "టెన్", "padi", "दस"],
  ["eleven", "పదకొండు", "padakondu", "ग्यारह"],
];
const marketNames = new Map([
  ["చిత్తూరు", "Chittoor"],
  ["चित्तूर", "Chittoor"],
  ["మదనపల్లె", "Madanapalle"],
  ["मदनपल्ली", "Madanapalle"],
  ["ములకలచెరువు", "Mulakalacheruvu"],
  ["मुलकलचेरुवु", "Mulakalacheruvu"],
  ["తిరుపతి", "Tirupati"],
  ["तिरुपति", "Tirupati"],
]);

function parseConditions(line: string, eitherWay: boolean): Conditions | null {
  // Parse the two tests as a pair. "Below" and "at most" have different boundaries, so accept only the latter.
  line = line
    .replace(/ and (?:there is |there's )?no rain(?: is forecast)?$/u, " and rain is at most 0 mm")
    .replace(/ వర్షం లేకపోతే$/u, " వర్షం 0 mm మించకపోతే")
    .replace(/ बारिश न हो$/u, " बारिश 0 mm से अधिक न हो");
  const found =
    /^(?:only )?if (.{1,64}?) beats (?:pickup|పికప్|पिकअप) by at least ₹?\s*([\d,.]+)(?: rupees)? and (?:the )?(?:rain|rainfall) is at most (\d+(?:\.\d+)?)\s*mm$/u.exec(
      line,
    ) ??
    /^(?:పికప్|pickup) కంటే (.+?)(?:లో| లో| lo) (?:కనీసం|at least) ₹?\s*([\d,.]+)(?: రూపాయలు| rupees)? ఎక్కువ వస్తే (?:మరియు )?(?:వర్షం|rain) (\d+(?:\.\d+)?)\s*(?:మిల్లీమీటర్లు|mm) మించకపోతే$/u.exec(
      line,
    ) ??
    /^(?:पिकअप|pickup) से (.+?) में (?:कम से कम|at least) ₹?\s*([\d,.]+)(?: रुपये| rupees)? (?:ज़्यादा|ज्यादा) मिले और (?:बारिश|rain) (\d+(?:\.\d+)?)\s*(?:मिमी|mm) से अधिक न हो$/u.exec(
      line,
    );
  if (!found || (eitherWay && /^only /.test(line))) return null;
  const minimum = rupeeValue(found[2]!);
  const maxRain = rupeeValue(found[3]!);
  if (!minimum || minimum > 1e9 || maxRain === null || maxRain > 3000) return null;
  const market = marketNames.get(found[1]!) ?? found[1]!;
  return { market, minimum, maxRain, eitherWay };
}

/** Recognize only complete instructions, including a finite duration and an affirmative fallback. */
export function briefingTurn(words: string): BriefingTurn | null {
  const text = utterance(words)
    .toLowerCase()
    .replace(/[.!?।]+$/u, "");
  const conditional =
    /(?:pickup|పికప్|पिकअप)/u.test(text) &&
    /(?:rain|వర్షం|बारिश)/u.test(text) &&
    /(?:morning|tomorrow|రేపు|कल सुबह)/u.test(text);
  if (!conditional && !/morning brief|ఉదయం నివేదిక|మార్నింగ్ బ్రీఫ్|सुबह की रिपोर्ट|మార్కెట్ వివరాలు|मंडी की रिपोर्ट/u.test(text))
    return null;
  if (/^(?:cancel (?:my )?morning brief(?:ing)?|ఉదయం నివేదిక రద్దు చేయండి|सुबह की रिपोर्ट रद्द करें)$/u.test(text))
    return "cancel";
  let phrase = text
    .replace(/^(?:please |నాకు |मुझे )/u, "")
    .replace(/^कल सुबह (?:साढ़े|साढ़े|साढे) (\S+) बजे /u, "कल सुबह $1:30 बजे ")
    .replace(/^రేపు ఉదయం (\S+) గంటలన్నరకు /u, "రేపు ఉదయం $1:30 గంటలకు ")
    .replace(/^రేపు ఉదయం (\S+) గంటలకు వాతావరణం (?:కూడా )?మార్కెట్ వివరాలు చెప్పండి/u, "brief $1 with weather")
    .replace(/^कल सुबह (\S+) बजे मौसम और मंडी की रिपोर्ट बताइए/u, "brief $1 with weather")
    .replace(
      /^(?:call me tomorrow morning at|give me (?:a |my )?morning brief(?:ing)? tomorrow at|tomorrow morning at|morning brief tomorrow at|morning briefing tomorrow at|రేపు ఉదయం నివేదిక|రేపు మార్నింగ్ బ్రీఫ్|repu morning brief|कल सुबह की रिपोर्ट|कल morning brief) /u,
      "brief ",
    )
    .replace(
      /^(?:రేపు ఉదయం|कल सुबह) (\S+) (?:గంటలకు|बजे) (?:మార్కెట్ వివరాలు చెప్పండి|నివేదిక ఇవ్వండి|मंडी की रिपोर्ट बताओ|मंडी की रिपोर्ट बताइए|morning brief)/u,
      "brief $1",
    );
  if (conditional)
    phrase = phrase.replace(/^(?:రేపు ఉదయం|कल सुबह) /u, "brief ").replace(/ (?:కాల్ చేయండి|फो[ऩ]+ करें|कॉल करें)$/u, "");
  phrase = phrase
    .replace(/^brief సరిగ్గా /u, "brief ")
    .replace(/^brief (?:साढ़े|साढ़े|साढे) (\S+)/u, "brief $1:30")
    .replace(/^brief (\S+) గంటలన్నరకు/u, "brief $1:30")
    .replace(/^brief ([^ :]+)(?=[: ]|$)/u, (full, hour) => {
      const i = spokenHours.findIndex((terms) => terms.includes(hour));
      return i < 0 ? full : "brief " + (7 + i);
    });
  const once = phrase.replace(
    /[, ]+for (?:three|3) (?:days|mornings)$| (?:మూడు|3) రోజులు$| (?:तीन|3) दिन(?: तक)?$/u,
    "",
  );
  const rule = once.replace(/[.,।]? (?:call me either way|either way|లేకపోయినా చెప్పండి|नहीं हुआ तो भी बताइए)$/u, "");
  const body = conditional ? rule.replace(/ (?:కాల్ చేయండి|కాల్ చేయి|कॉल करें)$/u, "") : rule;
  const match =
    /^brief (0?[7-9]|10|11)(?::([0-5]\d))?\s*(?:am|గంటలకు|बजे)?( with weather| వాతావరణం| मौसम)?(?: (?:and |with )?(?:trucks?|లారీలు|ट्रक) (\d(?:[ -]?\d){5}))?(?:[, ]+(.+))?$/u.exec(
      body,
    );
  if (!match) return "help";
  const pin = match[4]?.replace(/[ -]/g, "");
  const filter = match[5] && parseConditions(match[5], rule !== once);
  if ((match[5] || rule !== once || conditional) && !filter) return "help";
  return {
    time: match[1]!.padStart(2, "0") + ":" + (match[2] ?? "00"),
    weather: !!match[3] || !!filter,
    ...(pin ? { pin } : {}),
    ...(filter ? { filter } : {}),
    ...(once !== phrase ? { days: 3 as const } : {}),
  };
}

export function bindBriefing(choice: Selection, book: QuoteBook, pickup?: Pickup): Briefing | null {
  const { filter, ...rest } = choice;
  const grade = book.offers[0]?.grade;
  if (!grade) return null;
  if (!filter) return { ...rest, grade };
  const matches = book.request.markets.filter((m) => m.name.toLowerCase() === filter.market.toLowerCase());
  const target =
    filter.market === "first market" ? book.request.markets[0] : matches.length === 1 ? matches[0] : undefined;
  if (!target || !pickup || !pickupValue(book.request.quantityKg, pickup, 0)) return null;
  return { ...rest, grade, filter: { ...filter, market: target.name, pickup: { ...pickup } } };
}

export function briefingTime(plan: Briefing, now: number): number | null {
  if (plan.days !== undefined && plan.days !== 3) return null;
  const f = plan.filter;
  if (
    f !== undefined &&
    (!f ||
      !plan.weather ||
      !validPickup(f.pickup) ||
      typeof f.eitherWay !== "boolean" ||
      typeof f.market !== "string" ||
      !f.market ||
      !(f.minimum > 0 && f.minimum <= 1e9 && Math.round(f.minimum * 100) / 100 === f.minimum) ||
      !(f.maxRain >= 0 && f.maxRain <= 3000 && Math.round(f.maxRain * 100) / 100 === f.maxRain))
  )
    return null;
  if (
    typeof plan.time !== "string" ||
    !/^(?:0[789]|1[01]):[0-5]\d$/.test(plan.time) ||
    typeof plan.weather !== "boolean" ||
    typeof plan.grade !== "string" ||
    !plan.grade.trim() ||
    plan.grade.length > 100 ||
    /[\r\n]/u.test(plan.grade) ||
    (plan.pin !== undefined && (typeof plan.pin !== "string" || !/^\d{6}$/.test(plan.pin)))
  )
    return null;
  return inIndia(isoDay(now + 86_400_000), plan.time);
}

export function briefingQuestion(book: QuoteBook, plan: Briefing, web: boolean) {
  const { item, quantityKg, markets } = book.request;
  const where = markets.map((m) => m.name).join(", ");
  const f = plan.filter;
  const place = f?.market ?? markets[0]!.name;
  const truck = plan.pin?.split("").join(" ");
  const about =
    "Morning brief at " +
    plan.time +
    " IST · " +
    quantityKg +
    " kg " +
    item +
    ", " +
    plan.grade +
    " · " +
    where +
    (plan.weather ? " · Weather in " + place : "") +
    (truck ? " · Truck bulletin" : "") +
    (f
      ? " · " +
        place +
        " ≥ ₹" +
        f.minimum +
        " above pickup, rain ≤ " +
        f.maxRain +
        " mm" +
        (f.eitherWay ? " · update either way" : "")
      : "") +
    (plan.days ? " · 3 mornings" : "");
  const en =
    "Tomorrow at " +
    plan.time +
    " India time, compare " +
    quantityKg +
    " kg of " +
    item +
    ", grade " +
    plan.grade +
    ", at " +
    where +
    " using the same costs." +
    (plan.weather ? " Check the forecast for " + place + "." : "") +
    (truck ? " Check public truck bulletin " + truck + ". No booking." : "") +
    (web ? " Ring this tab once? Keep it open." : " Try one phone call?") +
    " Say yes or no.";
  const te =
    "రేపు ఉదయం " +
    plan.time +
    " భారత కాలమానం ప్రకారం, " +
    quantityKg +
    " కిలోల " +
    item +
    ", గ్రేడ్ " +
    plan.grade +
    ". అదే ఖర్చులతో " +
    where +
    " ధరలు పోలుస్తాను." +
    (plan.weather ? " " + place + " వాతావరణం చూస్తాను." : "") +
    (truck ? " లారీ ప్రకటన " + truck + " చూస్తాను. బుకింగ్ చేయను." : "") +
    (web ? " ఈ ట్యాబ్‌లో ఒక్కసారి కాల్ చేయనా? ట్యాబ్ తెరిచి ఉంచండి." : " ఒక్కసారి ఫోన్ చేయనా?") +
    " అవును లేదా కాదు చెప్పండి.";
  const hi =
    "कल सुबह " +
    plan.time +
    " भारतीय समय पर " +
    quantityKg +
    " किलो " +
    item +
    ", ग्रेड " +
    plan.grade +
    " के लिए उन्हीं खर्चों के साथ " +
    where +
    " के भाव मिलाऊँगी।" +
    (plan.weather ? " " + place + " का मौसम देखूँगी।" : "") +
    (truck ? " ट्रक की सार्वजनिक सूचना " + truck + " देखूँगी। बुकिंग नहीं करूँगी।" : "") +
    (web ? " इस टैब में एक बार कॉल करूँ? टैब खुला रखें।" : " एक बार फ़ोन करूँ?") +
    " हाँ या ना कहें।";
  const rule = f
    ? [
        place +
          " must beat pickup at ₹" +
          f.pickup.perKg +
          " per kg less ₹" +
          f.pickup.deductions +
          " by at least ₹" +
          f.minimum +
          " net, with at most " +
          f.maxRain +
          " mm of rain forecast. " +
          (f.eitherWay ? "Report even if missed or unknown. " : "Ring only if both are verified. "),
        place +
          "లో పికప్ కిలోకు ₹" +
          f.pickup.perKg +
          ", కోతలు ₹" +
          f.pickup.deductions +
          " కంటే కనీసం ₹" +
          f.minimum +
          " ఎక్కువ, వర్షం " +
          f.maxRain +
          " మిల్లీమీటర్లు మించకూడదు. " +
          (f.eitherWay ? "వివరాలు లేకున్నా, లక్ష్యం చేరకపోయినా తెలియజేస్తాను. " : "రెండూ నిర్ధారిస్తేనే కాల్ చేస్తాను. "),
        place +
          " में पिकअप ₹" +
          f.pickup.perKg +
          " प्रति किलो, कटौती ₹" +
          f.pickup.deductions +
          " से कम से कम ₹" +
          f.minimum +
          " अधिक और बारिश " +
          f.maxRain +
          " मिलीमीटर तक। " +
          (f.eitherWay ? "शर्त पूरी न हो या जानकारी न मिले तब भी बताऊँगी। " : "दोनों शर्तें सही हों तभी कॉल करूँगी। "),
      ]
    : ["", "", ""];
  return {
    about,
    en:
      rule[0] +
      en
        .replace("Tomorrow at", plan.days ? "For three mornings starting tomorrow, at" : "Tomorrow at")
        .replace("once?", plan.days ? "once each morning?" : "once?")
        .replace("one phone call?", plan.days ? "one phone call each morning?" : "one phone call?"),
    te: rule[1] + te.replace("రేపు ఉదయం", plan.days ? "రేపటి నుంచి మూడు రోజులు ఉదయం" : "రేపు ఉదయం"),
    hi: rule[2] + hi.replace("कल सुबह", plan.days ? "कल से तीन दिन हर सुबह" : "कल सुबह"),
  };
}

interface Forecast {
  url: string;
  quotes: string[];
  low: number;
  high: number;
  rain?: number;
}

/** An ambiguous same-name town is not enough to release a weather-dependent alert. */
function samePlace(place: Place, url: string, pinned?: Place) {
  const simple = (v: string) =>
    sound(
      v
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .replace(/\b(district|division|state)\b/gi, ""),
    );
  const name = place.name.replace(/\(.*?\)/g, "").trim();
  let actual = pinned;
  if (!actual) {
    const path = new URL(url).pathname
      .split("/daily-table/")[1]
      ?.split("/")
      .map((p) => decodeURIComponent(p));
    if (!path || path.length !== 5 || path[1] !== "India") return false;
    actual = { name: path[4]!, district: path[3]!, state: path[2]! };
  }
  return (
    !!simple(name) &&
    simple(name) === simple(actual.name) &&
    simple(place.state) === simple(actual.state) &&
    simple(place.district) === simple(actual.district)
  );
}

/** Only the dated forecast cells. Never take a generated answer or arbitrary text from a website. */
export async function briefWeather(
  place: Place,
  at: number,
  signal: AbortSignal,
  load = forecastPage,
): Promise<Forecast | null> {
  const page = await load({ name: place.name, district: place.district, state: place.state }, signal);
  if (!page) return null;
  try {
    signal.throwIfAborted();
    const { url, text } = await page.browser.visibleDocument();
    if (
      url !== page.url ||
      !/^https:\/\/www\.yr\.no\/en\/forecast\/daily-table\//.test(url) ||
      !samePlace(place, url, page.village)
    )
      return null;
    const row = forecastAnswer("weather today", text, new Date(at), page.village);
    const temperatures = row?.quotes.find((q) => /^-?\d+°\/-?\d+°$/.test(q));
    if (!row || !temperatures) return null;
    const [high, low] = temperatures.replaceAll("°", "").split("/").map(Number);
    if (high === undefined || low === undefined || high < low || high > 60 || low < -70) return null;
    const match = /^Precipitation (\d+(?:\.\d+)?) ?mm$/.exec(row.quotes.at(-1)!);
    const rain = match ? Number(match[1]) : undefined;
    if (rain !== undefined && (!Number.isFinite(rain) || rain > 3000)) return null;
    return { url, quotes: row.quotes, high, low, rain };
  } finally {
    await page.browser.close();
  }
}

/** Assemble independently checked components. The truck count is advisory only and never changes costs. */
export function morningReport(
  request: Comparison,
  plan: Briefing,
  result: ComparisonResult,
  forecast: Forecast | null,
  trucks: number | null,
  now: number,
) {
  const condition = { test: "net_above" as const, number: 1, grade: plan.grade };
  const book = result.book;
  const lines: string[][] = [];
  let proof: Evidence | undefined;
  let gain: number | undefined;
  const filter = plan.filter;
  if (
    result.status === "done" &&
    book &&
    current(book, now) &&
    netKey(book.request, condition) === netKey(request, condition) &&
    book.offers.every((o) => o.date === isoDay(now) && o.grade.trim().toLowerCase() === plan.grade.trim().toLowerCase())
  ) {
    const sorted = book.offers
      .map((o) => ({ name: o.market.name, net: proceeds(o.modal, request.quantityKg, o.market).net }))
      .sort((a, b) => b.net - a.net);
    const amounts = sorted.map((o) => o.name + " ₹" + o.net / 100).join(", ");
    const tie = sorted[0]!.net === sorted[1]!.net;
    const target = filter && sorted.find((m) => m.name === filter.market);
    if (filter && target) gain = pickupValue(request.quantityKg, filter.pickup, target.net)?.gap;
    const load = request.quantityKg + " kg " + request.item + ", " + plan.grade;
    lines.push([
      "Today's estimated net for " +
        load +
        " after your costs, highest first. " +
        amounts +
        (tie ? ". The top estimates tie." : ".") +
        " Private source, Mandi Bhav India. Confirm before selling.",
      load +
        ". మీ ఖర్చుల తర్వాత ఈరోజు అంచనాలు, అత్యధికం నుంచి. " +
        amounts +
        (tie ? ". మొదటి అంచనాలు సమానం." : ".") +
        " మూలం మండీ భావ్ ఇండియా ప్రైవేట్ సైట్. అమ్మే ముందు నిర్ధారించుకోండి.",
      load +
        " के लिए आपके खर्च के बाद आज का अनुमान, सबसे अधिक से शुरू। " +
        amounts +
        (tie ? "। पहले भाव बराबर हैं।" : "।") +
        " निजी स्रोत मंडी भाव इंडिया। बेचने से पहले जाँचें।",
    ]);
    proof = {
      answer: lines[0]![0]!,
      checkedAt: book.checkedAt,
      url: result.url,
      site: result.site,
      quotes: result.quotes,
      sources: [...(result.sources ?? [])],
      official: false,
      support: result.support,
    };
  } else
    lines.push([
      "I couldn't verify matching prices today. No market ranking.",
      "ఈరోజు సరిపోలే ధరలు దొరకలేదు. మార్కెట్లను పోల్చలేదు.",
      "आज एक जैसे भाव की पुष्टि नहीं हुई। मंडियों की तुलना नहीं हो सकी।",
    ]);
  if (plan.weather) {
    const place = filter?.market ?? request.markets[0]!.name;
    if (forecast) {
      const { high, low, rain, url, quotes } = forecast;
      const label = "Yr · " + place;
      lines.push([
        place +
          " forecast from Yr, " +
          low +
          " to " +
          high +
          " degrees." +
          (rain !== undefined ? " Expected rain " + rain + " mm." : ""),
        place +
          " వై ఆర్ అంచనా " +
          low +
          " నుంచి " +
          high +
          " డిగ్రీలు." +
          (rain !== undefined ? " అంచనా వర్షం " + rain + " మిల్లీమీటర్లు." : ""),
        place +
          " में वाई आर का अनुमान " +
          low +
          " से " +
          high +
          " डिग्री।" +
          (rain !== undefined ? " बारिश का अनुमान " + rain + " मिलीमीटर।" : ""),
      ]);
      if (proof) proof.sources!.push({ site: label, quotes, url });
      else proof = { answer: lines.at(-1)![0]!, checkedAt: now, url, site: label, quotes, official: false };
    } else lines.push(["I couldn't check the forecast.", "వాతావరణం నిర్ధారించలేకపోయాను.", "मौसम की पुष्टि नहीं हो सकी।"]);
  }
  if (plan.pin) {
    if (trucks !== null && Number.isSafeInteger(trucks) && trucks >= 0) {
      lines.push([
        "Public truck listings open: " + trucks + ". Nothing booked.",
        "అందుబాటులో ఉన్న లారీ ప్రకటనలు " + trucks + ". బుకింగ్ చేయలేదు.",
        "उपलब्ध ट्रक सूचनाएँ " + trucks + "। कोई बुकिंग नहीं हुई।",
      ]);
    } else lines.push(["Truck bulletin unavailable.", "లారీ ప్రకటన అందుబాటులో లేదు.", "ट्रक सूचना उपलब्ध नहीं है।"]);
  }
  let ring = true;
  if (filter) {
    const rain = forecast?.rain;
    const known = gain !== undefined && rain !== undefined && Number.isFinite(rain) && rain >= 0 && rain <= 3000;
    const met = known && gain !== undefined && gain >= Math.round(filter.minimum * 100) && rain <= filter.maxRain;
    ring = met || filter.eitherWay;
    const reason = !known
      ? ["Both conditions could not be verified.", "రెండు షరతులను నిర్ధారించలేకపోయాను.", "दोनों शर्तों की पुष्टि नहीं हो सकी।"]
      : met
        ? ["Both conditions met.", "రెండు షరతులు నెరవేరాయి.", "दोनों शर्तें पूरी हुईं।"]
        : ["Your conditions were not met.", "మీ షరతులు నెరవేరలేదు.", "आपकी शर्तें पूरी नहीं हुईं।"];
    const amount = gain === undefined ? "" : "₹" + Math.abs(gain) / 100;
    lines.unshift([
      reason[0] +
        " " +
        (gain === undefined
          ? ""
          : gain === 0
            ? filter.market + " ties pickup. "
            : filter.market + " is " + amount + (gain < 0 ? " below" : " above") + " pickup. ") +
        "Target ₹" +
        filter.minimum +
        " net gain, rain at most " +
        filter.maxRain +
        " mm. Recheck the pickup offer.",
      reason[1] +
        " " +
        (gain === undefined
          ? ""
          : gain === 0
            ? filter.market + " అంచనా పికప్‌తో సమానం. "
            : filter.market + "లో పికప్ కంటే " + amount + (gain < 0 ? " తక్కువ. " : " ఎక్కువ. ")) +
        "లక్ష్యం ₹" +
        filter.minimum +
        " ఎక్కువ, వర్షం " +
        filter.maxRain +
        " మిల్లీమీటర్ల వరకు. పికప్ ధర మళ్లీ అడగండి.",
      reason[2] +
        " " +
        (gain === undefined
          ? ""
          : gain === 0
            ? filter.market + " और पिकअप बराबर हैं। "
            : filter.market + " में पिकअप से " + amount + (gain < 0 ? " कम। " : " अधिक। ")) +
        "लक्ष्य ₹" +
        filter.minimum +
        " ज़्यादा, बारिश " +
        filter.maxRain +
        " मिलीमीटर तक। पिकअप भाव फिर जाँचें।",
    ]);
  }
  const join = (i: number) => lines.map((row) => row[i]).join(" ");
  if (proof) proof.answer = join(0);
  return { en: join(0), te: join(1), hi: join(2), proof, ring };
}
