import type { Evidence } from "../evidence.ts";
import { inIndia, isoDay } from "../when.ts";
import { current, netKey, proceeds, type Comparison, type ComparisonResult, type QuoteBook } from "./markets.ts";
import { forecastAnswer, forecastPage } from "./forecast.ts";
import type { Place } from "./placenames.ts";

/** A single update. The six digits identify a PUBLIC bulletin, never a task key. */
export interface Briefing {
  time: string;
  weather: boolean;
  pin?: string;
  grade: string;
}
type Selection = Omit<Briefing, "grade">;
export type BriefingTurn = Selection | "cancel" | "help";

export function planNow(words:string) {
  const text=words.trim().toLowerCase().replace(/[.!?।]+$/u,"")
    .replace(/[०-९౦-౯]/gu,d=>String(d.charCodeAt(0)-(d>="౦"?0xc66:0x966))).replace(/\s+/g," ");
  const command=/^(?:(?:my )?farm plan(?: now)?|ఇప్పుడు పంట ప్రణాళిక|आज की खेती की योजना)( with weather| వాతావరణం| मौसम)?(?: (?:and |with )?(?:trucks?|లారీలు|ट्रक) (\d(?:[ -]?\d){5}))?$/u.exec(text);
  if (!command) return null;
  return {weather:!!command[1],pin:command[2]?.replace(/[ -]/g,"")};
}

/** A closed grammar keeps unclear dates, negated requests and recurring calls out of the scheduler. */
export function briefingTurn(words: string): BriefingTurn | null {
  const text = words.normalize("NFC").toLowerCase().trim().replace(/[.!?।]+$/u, "")
    .replace(/[०-९౦-౯]/gu, d => String(d.charCodeAt(0) - (d >= "౦" ? 0xc66 : 0x966)))
    .replace(/\s+/g, " ");
  if (!/morning brief|ఉదయం నివేదిక|सुबह की रिपोर्ट/u.test(text)) return null;
  if (/^(?:cancel (?:my )?morning brief(?:ing)?|ఉదయం నివేదిక రద్దు చేయండి|सुबह की रिपोर्ट रद्द करें)$/u.test(text)) return "cancel";
  const match = /^(?:morning brief(?:ing)? tomorrow at|రేపు ఉదయం నివేదిక|कल सुबह की रिपोर्ट) (0?[7-9]|10|11)(?::([0-5]\d))?\s*(?:am|గంటలకు|बजे)?( with weather| వాతావరణం| मौसम)?(?: (?:and |with )?(?:trucks?|లారీలు|ट्रक) (\d(?:[ -]?\d){5}))?$/u.exec(text);
  if (!match) return "help";
  const pin = match[4]?.replace(/[ -]/g, "");
  return { time: match[1]!.padStart(2, "0") + ":" + (match[2] ?? "00"), weather: !!match[3], ...(pin ? { pin } : {}) };
}

export function briefingTime(plan: Briefing, now: number): number | null {
  if (typeof plan.time !== "string" || !/^(?:0[789]|1[01]):[0-5]\d$/.test(plan.time) ||
      typeof plan.weather !== "boolean" || typeof plan.grade !== "string" ||
      !plan.grade.trim() || plan.grade.length > 100 || /[\r\n]/u.test(plan.grade) ||
      (plan.pin !== undefined && (typeof plan.pin !== "string" || !/^\d{6}$/.test(plan.pin)))) return null;
  return inIndia(isoDay(now + 86_400_000), plan.time);
}

export function briefingQuestion(book: QuoteBook, plan: Briefing, web: boolean) {
  const { item, quantityKg, markets } = book.request;
  const where = markets.map(m => m.name).join(", ");
  const place = markets[0]!.name;
  const truck = plan.pin?.split("").join(" ");
  const about = "Morning brief at " + plan.time + " IST · " + quantityKg + " kg " + item + ", " + plan.grade +
    " · " + where + (plan.weather ? " · Weather in " + place : "") + (truck ? " · Truck bulletin" : "");
  const en = "Tomorrow at " + plan.time + " India time, compare " + quantityKg + " kg of " + item + ", grade " + plan.grade +
    ", at " + where + " using the same costs." + (plan.weather ? " Check the forecast for " + place + "." : "") +
    (truck ? " Check public truck bulletin " + truck + ". No booking." : "") +
    (web ? " Ring this tab once? Keep it open." : " Try one phone call?") + " Say yes or no.";
  const te = "రేపు ఉదయం " + plan.time + " భారత కాలమానం ప్రకారం, " + quantityKg + " కిలోల " + item + ", గ్రేడ్ " + plan.grade +
    ". అదే ఖర్చులతో " + where + " ధరలు పోలుస్తాను." + (plan.weather ? " " + place + " వాతావరణం చూస్తాను." : "") +
    (truck ? " లారీ ప్రకటన " + truck + " చూస్తాను. బుకింగ్ చేయను." : "") +
    (web ? " ఈ ట్యాబ్‌లో ఒక్కసారి కాల్ చేయనా? ట్యాబ్ తెరిచి ఉంచండి." : " ఒక్కసారి ఫోన్ చేయనా?") + " అవును లేదా కాదు చెప్పండి.";
  const hi = "कल सुबह " + plan.time + " भारतीय समय पर " + quantityKg + " किलो " + item + ", ग्रेड " + plan.grade +
    " के लिए उन्हीं खर्चों के साथ " + where + " के भाव मिलाऊँगी।" + (plan.weather ? " " + place + " का मौसम देखूँगी।" : "") +
    (truck ? " ट्रक की सार्वजनिक सूचना " + truck + " देखूँगी। बुकिंग नहीं करूँगी।" : "") +
    (web ? " इस टैब में एक बार कॉल करूँ? टैब खुला रखें।" : " एक बार फ़ोन करूँ?") + " हाँ या ना कहें।";
  return { about, en, te, hi };
}

interface Forecast {
  url: string;
  quotes: string[];
  low: number;
  high: number;
  rain?: number;
}
/** Only the dated forecast cells. Never take a generated answer or arbitrary text from a website. */
export async function briefWeather(place: Place, at: number, signal: AbortSignal, load = forecastPage): Promise<Forecast | null> {
  const page = await load({ name: place.name, district: place.district, state: place.state }, signal);
  if (!page) return null;
  try {
    signal.throwIfAborted();
    const { url, text } = await page.browser.visibleDocument();
    if (url !== page.url || !/^https:\/\/www\.yr\.no\/en\/forecast\/daily-table\//.test(url)) return null;
    const row = forecastAnswer("weather today", text, new Date(at), page.village);
    const temperatures = row?.quotes.find(q => /^-?\d+°\/-?\d+°$/.test(q));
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
export function morningReport(request: Comparison, plan: Briefing, result: ComparisonResult, forecast: Forecast | null,
  trucks: number | null, now: number) {
  const condition = { test: "net_above" as const, number: 1, grade: plan.grade };
  const book = result.book;
  const lines: string[][] = [];
  let proof: Evidence | undefined;
  if (result.status === "done" && book && current(book, now) &&
      netKey(book.request, condition) === netKey(request, condition) &&
      book.offers.every(o => o.date === isoDay(now) && o.grade.trim().toLowerCase() === plan.grade.trim().toLowerCase())) {
    const sorted = book.offers.map(o => ({ name: o.market.name, net: proceeds(o.modal, request.quantityKg, o.market).net }))
      .sort((a,b) => b.net - a.net);
    const amounts = sorted.map(o => o.name + " ₹" + o.net / 100).join(", ");
    const tie = sorted[0]!.net === sorted[1]!.net;
    const load = request.quantityKg + " kg " + request.item + ", " + plan.grade;
    lines.push(["Today's estimated net for " + load + " after your costs, highest first. " + amounts + (tie ? ". The top estimates tie." : ".") + " Private source, Mandi Bhav India. Confirm before selling.",
      load + ". మీ ఖర్చుల తర్వాత ఈరోజు అంచనాలు, అత్యధికం నుంచి. " + amounts + (tie ? ". మొదటి అంచనాలు సమానం." : ".") + " మూలం మండీ భావ్ ఇండియా ప్రైవేట్ సైట్. అమ్మే ముందు నిర్ధారించుకోండి.",
      load + " के लिए आपके खर्च के बाद आज का अनुमान, सबसे अधिक से शुरू। " + amounts + (tie ? "। पहले भाव बराबर हैं।" : "।") + " निजी स्रोत मंडी भाव इंडिया। बेचने से पहले जाँचें।"]);
    proof = { answer: lines[0]![0]!, checkedAt: book.checkedAt, url: result.url, site: result.site,
      quotes: result.quotes, sources: [...(result.sources ?? [])], official: false, support: result.support };
  } else lines.push(["I couldn't verify matching prices today. No market ranking.",
    "ఈరోజు సరిపోలే ధరలు దొరకలేదు. మార్కెట్లను పోల్చలేదు.", "आज एक जैसे भाव की पुष्टि नहीं हुई। मंडियों की तुलना नहीं हो सकी।"]);
  if (plan.weather) {
    const place = request.markets[0]!.name;
    if (forecast) {
      const { high, low, rain, url, quotes } = forecast;
      const label = "Yr · " + place;
      lines.push([place + " forecast from Yr, " + low + " to " + high + " degrees." + (rain !== undefined ? " Expected rain " + rain + " mm." : ""),
        place + " వై ఆర్ అంచనా " + low + " నుంచి " + high + " డిగ్రీలు." + (rain !== undefined ? " అంచనా వర్షం " + rain + " మిల్లీమీటర్లు." : ""),
        place + " में वाई आर का अनुमान " + low + " से " + high + " डिग्री।" + (rain !== undefined ? " बारिश का अनुमान " + rain + " मिलीमीटर।" : "")]);
      if (proof) proof.sources!.push({ site: label, quotes, url });
      else proof = { answer: lines.at(-1)![0]!, checkedAt: now, url, site: label, quotes, official: false };
    } else lines.push(["I couldn't check the forecast.", "వాతావరణం నిర్ధారించలేకపోయాను.", "मौसम की पुष्टि नहीं हो सकी।"]);
  }
  if (plan.pin) {
    if (trucks !== null && Number.isSafeInteger(trucks) && trucks >= 0) {
      lines.push(["Public truck listings open: " + trucks + ". Nothing booked.", "అందుబాటులో ఉన్న లారీ ప్రకటనలు " + trucks + ". బుకింగ్ చేయలేదు.", "उपलब्ध ट्रक सूचनाएँ " + trucks + "। कोई बुकिंग नहीं हुई।"]);
    } else lines.push(["Truck bulletin unavailable.", "లారీ ప్రకటన అందుబాటులో లేదు.", "ट्रक सूचना उपलब्ध नहीं है।"]);
  }
  const join = (i: number) => lines.map(row => row[i]).join(" ");
  return { en: join(0), te: join(1), hi: join(2), proof };
}
