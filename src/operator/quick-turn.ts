import { LANGUAGES, type Language } from "../config.ts";
import type { Task } from "./navigator.ts";

const scheduledDays = [
  ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  ["ఆదివారం", "సోమవారం", "మంగళవారం", "బుధవారం", "గురువారం", "శుక్రవారం", "శనివారం"],
  ["रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"],
] as const;

/** Localize only our own exact timetable and forecast sentences. Any new
 * format goes through the ordinary checked translation path. */
export function quickWords(checked: string, lang: string, source: string): string | null {
  if (lang !== "te" && lang !== "hi") return null;
  const te = lang === "te";
  const timetable = /^([a-zA-Z .()-]{1,70}), train (\d{5}), leaves ([a-zA-Z .()-]{1,95}) at ((?:[01]\d|2[0-3]):[0-5]\d)\. It runs (daily|on [a-zA-Z, ]+)\.$/.exec(checked);
  if (timetable && source === "etrain.info") {
    const [, name, number, place, clock, weekly] = timetable;
    const days = weekly!.slice(3).split(", ").map(day => scheduledDays[te ? 1 : 2][scheduledDays[0].findIndex(d => d === day)]);
    if (weekly !== "daily" && days.some(d => !d)) return null;
    const runs = weekly === "daily" ? te ? "ప్రతి రోజు" : "रोज़" : days.join(", ");
    return te ? name + " రైలు నంబరు " + number + ", " + place + " నుంచి " + runs + " " + clock + "కి బయలుదేరుతుంది. ఇది ప్రభుత్వేతర eTrain సమయ పట్టిక ప్రకారం."
      : name + " गाड़ी नंबर " + number + ", " + place + " से " + runs + " " + clock + " बजे चलती है। यह गैर सरकारी eTrain की समय सारणी है।";
  }
  const forecast = /^On [A-Za-z]+, (\d{1,2} [A-Za-z]+), (?:(\d+(?:\.\d+)?) mm of rain is expected|no rain is expected) in ([A-Za-z,. ()-]{1,135})\. The temperature will be between (-?\d+) and (-?\d+) degrees\.$/.exec(checked);
  if (forecast && source.startsWith("Yr,")) {
    const [, date, mm, place, low, high] = forecast;
    return te ? date + "న " + place + "లో " + (mm ? mm + " మిల్లీమీటర్ల వర్షం కురిసే అవకాశం ఉంది." : "వర్ష సూచన లేదు.") + " Yr అంచనా ప్రకారం ఉష్ణోగ్రత " + low + " నుంచి " + high + " డిగ్రీల మధ్య ఉంటుంది."
      : date + " को " + place + " में " + (mm ? mm + " मिलीमीटर बारिश होने का अनुमान है।" : "बारिश का अनुमान नहीं है।") + " Yr के अनुसार तापमान " + low + " से " + high + " डिग्री के बीच रहेगा।";
  }
  return null;
}

const plain = (s: string) => s.normalize("NFC").trim().toLowerCase().replace(/[.!?।,]+$/u, "").replace(/\s+/g, " ");
const accents: Record<string, string[]> = {
  te: ["తెలుగులో", "తెలుగు లో", "तेलुगु", "telugulo"],
  hi: ["हिंदी", "हिन्दी में", "हिंदी में", "हिंदी मे", "హిందీ", "హిందీలో", "hindi mein", "hindi me"],
  en: ["अंग्रेज़ी", "अंग्रेजी", "इंग्लिश", "ఇంగ్లీషులో", "ఇంగ్లీష్", "ఇంగ్లీష్ లో", "ఇంగ్లీష్‌లో", "english lo"],
};

/** Only a complete language request changes the voice by name. A query about
 * English classes or the Telugu Express remains an ordinary query. */
export function namedLanguage(words: string): Language | undefined {
  const name = plain(words)
    .replace(/^(?:please |can you |could you )?(?:switch to |change to |speak in |speak |reply in |answer in |talk in |continue in |in )?/, "")
    .replace(/(?: please| లో చెప్పండి| చెప్పండి| మాట్లాడండి| में बोलो| बोलो| बोलिए| बताइए| cheppu| cheppandi| bolo)$/, "");
  return LANGUAGES.find(l => [l.english.toLowerCase(), l.native, ...accents[l.id] ?? []].includes(name));
}

/** Distinct scripts with more than a place name. Hindi and Marathi share
 * Devanagari. Preserve a selected Marathi voice unless explicitly requested. */
export function writtenLanguage(words: string, current: Language): Language | undefined {
  const letters = words.match(/\p{L}/gu) ?? [];
  const dominates = (script: RegExp) => letters.filter(x => script.test(x)).length >= Math.max(5, 0.65 * letters.length);
  if (words.trim().split(/\s+/).length < 2) return;
  const id = dominates(/\p{Script=Telugu}/u) ? "te"
    : current.id !== "mr" && dominates(/\p{Script=Devanagari}/u) && /(?:क्या|कब|की|का|कहाँ|है|में|बताओ|बताएं|करो|कितना|कितनी|कैसे)/u.test(words) ? "hi"
    : current.id !== "en" && /^(?:what (?:is|time|are|does)|which (?:market|train|station)|how (?:do|much|many|can)|where (?:can|is)|when (?:does|is|will)|will it|tell me (?:the|about))\s/i.test(words) && dominates(/\p{Script=Latin}/u) ? "en" : undefined;
  return id && id !== current.id ? LANGUAGES.find(l => l.id === id) : undefined;
}

export const stopRequest = (text: string) =>
  /^(?:please )?(?:stop(?: now| searching| looking| the search| that| talking)?|cancel (?:the |this )?(?:lookup|search)|ఆపు|ఆపండి|వెతకడం ఆపండి|రద్దు చేయండి|रुको|रुकिए|बंद करो|बस करो|खोज रोकें|ఆగు|aapu|aapandi|ruk jao)$/u.test(plain(text));

/** No substring matches, loose yes/no interpretation or inference from silence. */
export function returnChoice(text: string): "accept" | "decline" | null {
  const s = plain(text);
  if (/^(?:please )?(?:do not call(?: me)? back|don't call(?: me)? back|don’t call(?: me)? back|no callback|తిరిగి కాల్ చేయకండి|వద్దు తిరిగి కాల్ చేయకండి|वापस कॉल मत करना|कॉल मत करना|वापस फोन मत करना)$/u.test(s)) return "decline";
  if (/^(?:yes,? |please )?(?:call me back(?: with (?:the|that) answer)?|ring me back|call back with the answer|తిరిగి కాల్ చేయండి|నాకు తిరిగి కాల్ చేయండి|నాకు మళ్ళీ ఫోన్ చేయండి|తర్వాత కాల్ చేయండి|tirigi call cheyyandi|मुझे वापस कॉल करें|वापस कॉल करें|मुझे वापस कॉल करो|कॉल बैक करो|वापस फोन करें)(?: please)?$/u.test(s)) return "accept";
  return null;
}

const localNames = new Map([
  ["విశాఖపట్నం", "Visakhapatnam"], ["విజయవాడ", "Vijayawada"], ["హైదరాబాద్", "Hyderabad"],
  ["సికింద్రాబాద్", "Secunderabad"], ["తిరుపతి", "Tirupati"], ["వైజాగ్", "Visakhapatnam"],
  ["చిత్తూరు", "Chittoor"], ["మదనపల్లె", "Madanapalle"], ["గుంటూరు", "Guntur"],
  ["दिल्ली", "Delhi"], ["नई दिल्ली", "New Delhi"], ["मुंबई", "Mumbai"], ["हैदराबाद", "Hyderabad"],
  ["विशाखापत्तनम", "Visakhapatnam"], ["लखनऊ", "Lucknow"], ["पटना", "Patna"],
]);
const services = new Map([
  ["గోదావరి", "Godavari"], ["చార్మినార్", "Charminar"], ["గౌతమి", "Gautami"],
  ["गोदावरी", "Godavari"], ["चारमीनार", "Charminar"], ["पुष्पक", "Pushpak"],
]);

/** This parses requests, never the facts themselves. Times and weather still
 * have to pass the ordinary page, station, date and evidence checks. */
export function quickTask(input: string): Task | null {
  const s = input.normalize("NFC").trim().replace(/[?!.।]+$/u, "").replace(/\s+/g, " ");
  if (s.length > 145) return null;
  const from = /^([^\s]+) (?:ఎక్స్[‌‍]?ప్రెస్|एक्सप्रेस) (.+?) (?:నుంచి|నుండి|से) (?:ఎన్ని గంటలకు బయలుదేరుతుంది|ఎప్పుడు బయలుదేరుతుంది|కదులుతుంది|कितने बजे चलती है|कितने बजे निकलती है|कब निकलती है)$/u.exec(s);
  const english = /^(?:when|what time) does (?:the )?([a-z]+(?: [a-z]+)? express|(?:train )?\d{5}) (?:leave|depart)(?: from)? ([a-z]+(?: [a-z]+){0,2})$/i.exec(s);
  const train = english?.[1]?.replace(/^train /i, "") ?? (from && services.has(from[1]!) ? services.get(from[1]!) + " Express" : undefined);
  const station = english?.[2] ?? (from ? localNames.get(from[2]!) : undefined);
  if (train && station && !/\b(?:and|now|on|today|tonight|tomorrow|for|via|to|at|late|from|this|next|every|yesterday|daily|morning|evening|scheduled|live|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(station)) {
    return { siteId: "etrain", goal: "What time does " + train + " depart from " + station + " on its regular timetable?", train: { train, from: station, to: "" } };
  }
  const weather = /^(?:what(?:'s| is) the (?:weather|forecast)|weather) in ([a-z]+(?: [a-z]+)?) (today|tomorrow)$/i.exec(s);
  const telugu = /^(నేడు|ఈరోజు|ఈ రోజు|రేపు) (.+?)(?:లో| లో) (?:వర్షం వస్తుందా|వాతావరణం ఎలా ఉంటుంది)$/u.exec(s);
  const hindi = /^(आज|कल) (.+?) में (?:बारिश होगी|मौसम कैसा रहेगा)$/u.exec(s);
  const village = weather?.[1] ?? localNames.get(telugu?.[2] ?? hindi?.[2] ?? "");
  if (village && !/\b(?:and|now|or|near|today|tomorrow|next|since|after|before|every|on|to|for|until)\b/i.test(village)) {
    const day = weather?.[2] ?? (telugu?.[1] === "రేపు" || hindi?.[1] === "कल" ? "tomorrow" : "today");
    return { siteId: "villageweather", goal: "Weather and rain forecast in " + village + " " + day + "?", search: village, local: telugu?.[2] ?? hindi?.[2] ?? village };
  }
  return null;
}
