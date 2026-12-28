import { rupees } from "./operator/market-data.ts";
import type { localQuote } from "./operator/markets.ts";
import type { Place } from "./operator/placenames.ts";
import { towns } from "./operator/towns.ts";
import { asciiDigits } from "./spoken-digits.ts";
import type { Keeper, Owner } from "./watch.ts";
import { inIndia, isoDay } from "./when.ts";

const markets = [
  ["Madanapalle", "Annamayya", "మదనపల్లె", "मदनपल्ली", "madanapalli"],
  ["Mulakalacheruvu", "Annamayya", "ములకలచెరువు", "मुलकलचेरुवु"],
  ["Chittoor", "Chittoor", "చిత్తూరు", "चित्तूर"],
  ["Tirupati", "Tirupati", "తిరుపతి", "तिरुपति"],
  ["Gondal", "Rajkot", "గోండల్", "गोंडल"],
] as const;
const crops = [
  ["Tomato", "టమాటా", "टमाटर", "టమోటా", "టమాటాలు", "tomatoes"],
  ["Onion", "ఉల్లిపాయ", "प्याज", "ఉల్లి", "ఉల్లిపాయలు", "onions", "प्याज़"],
  ["Potato", "బంగాళాదుంప", "आलू", "potatoes"],
  ["Brinjal", "వంకాయ", "बैंगन", "వంకాయలు", "eggplant"],
] as const;
const normalize = (s: string) =>
  asciiDigits(s)
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200c\u200d]/gu, "")
    .replace(/[.!,।?]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
type Draft = { item?: string; town?: string; hour?: number; mode: "dry" | "monitor"; day: string; expires: number };
export interface FarmOrder {
  item: string;
  town: string;
  mode: "dry" | "monitor";
  at: number;
}
const minute = 60000;
export function farmPlace(town: string): Place | undefined {
  const row = markets.find((m) => m[0] === town);
  return row ? { name: row[0], district: row[1], state: town === "Gondal" ? "Gujarat" : "Andhra Pradesh" } : undefined;
}
export function validFarm(order: FarmOrder, now: number) {
  const h = new Date(order.at + 330 * minute);
  return (
    !!farmPlace(order.town) &&
    crops.some((c) => c[0] === order.item) &&
    Number.isSafeInteger(order.at) &&
    (order.mode === "dry"
      ? isoDay(order.at) === isoDay(now + 86400000) &&
        h.getUTCHours() >= 6 &&
        h.getUTCHours() <= 11 &&
        order.at % 3600000 === 1800000
      : order.mode === "monitor" &&
        order.at >= now - 5000 &&
        order.at <= now + minute &&
        h.getUTCHours() >= 7 &&
        h.getUTCHours() < 21)
  );
}
function match(line: string, choices: readonly (readonly string[])[], city = false) {
  return choices
    .filter((row) =>
      row.some((term, i) => !(city && i === 1) && (" " + line + " ").includes(" " + normalize(term) + " ")),
    )
    .map((row) => row[0]!);
}
const hours = [
  ["six", "ఆరు", "छह"],
  ["seven", "ఏడు", "सात"],
  ["eight", "ఎనిమిది", "आठ"],
  ["nine", "తొమ్మిది", "नौ"],
  ["ten", "పది", "दस"],
  ["eleven", "పదకొండు", "ग्यारह"],
];
const say = (lang: string, en: string, te: string, hi: string) => (lang === "te" ? te : lang === "hi" ? hi : en);
const label = (item: string, lang: string) =>
  crops.find((r) => r[0] === item)?.[lang === "te" ? 1 : lang === "hi" ? 2 : 0] ?? item;
const marketName = (town: string, lang: string) =>
  markets.find((r) => r[0] === town)?.[lang === "te" ? 2 : lang === "hi" ? 3 : 0] ?? town;
const invalid = (lang: string) =>
  say(
    lang,
    "Nothing saved. Ask for one market, one crop and an exact morning hour from 6 to 11.",
    "ఏమీ దాచలేదు. ఒక మార్కెట్, ఒక పంట, ఉదయం 6 నుంచి 11 లోపు గంట చెప్పండి.",
    "कुछ दर्ज नहीं किया। एक मंडी, एक फसल और सुबह 6 से 11 के बीच का घंटा बताइए।",
  );
const stop = /^(?:no|stop|cancel|never mind|no thanks|వద్దు|రద్దు|ఆపు|नहीं|रद्द करो)$/u;
const confirm = /^(?:yes|yes please|confirm|yes confirm|అవును|అవునండి|ఖరారు|సరే|हाँ|जी हाँ|पुष्टि)$/u;
/** Match a named town exactly and stay within a 100 km straight-line radius.
 * We only suggest supported markets. No distance estimate is used to quote a price. */
export function nearbyMarket(place: string, state: string) {
  const points = towns().filter((t) => normalize(t.state) === normalize(state));
  const here = points.find((t) => normalize(t.name) === normalize(place));
  if (!here) return;
  const rad = Math.PI / 180;
  let best = 100,
    selected: string | undefined;
  for (const [name] of markets) {
    const town = points.find((t) => t.name === name);
    if (!town || farmPlace(name)?.state !== town.state) continue;
    const a =
      Math.sin(((town.lat - here.lat) * rad) / 2) ** 2 +
      Math.cos(here.lat * rad) * Math.cos(town.lat * rad) * Math.sin(((town.lon - here.lon) * rad) / 2) ** 2;
    const km = 12742 * Math.asin(Math.sqrt(a));
    if (km < best) {
      best = km;
      selected = town.name;
    }
  }
  return selected;
}
export class FarmCallback {
  private suggestion?: { town?: string; item: string; expires: number };
  suggest(gap: { place: string; state: string; item: string }, lang: string, now = Date.now()) {
    const town = nearbyMarket(gap.place, gap.state);
    const item = crops.find((c) => normalize(c[0]) === normalize(gap.item))?.[0];
    if (!item || !["te", "hi", "en"].includes(lang)) return "";
    this.suggestion = { town, item, expires: now + 60000 };
    const target = town ? marketName(town, lang) : "";
    return say(
      lang,
      " To review a wholesale price watch" +
        (town ? " at " + target : " for a supported mandi") +
        ", say watch local price.",
      (town ? " " + target : "") + " మండీ ధర కోసం స్థానిక ధర గమనించు అనండి.",
      (town ? " " + target : "") + " मंडी के लिए स्थानीय भाव देखो कहें।",
    );
  }
  private draft?: Draft;
  clear() {
    this.draft = undefined;
    this.suggestion = undefined;
  }
  pending() {
    return !!this.draft && this.draft.expires > Date.now();
  }
  async reply(words: string, lang: string, keeper: Keeper | undefined, owner: Owner | undefined, now = Date.now()) {
    const text = normalize(words).replace(/(మదనపల్లె|ములకలచెరువు|చిత్తూరు|తిరుపతి|గోండల్)లో/gu, "$1 లో");
    const dry =
      /(?:no rain|doesn't rain|does not rain|won't rain|no rainfall|rain is not forecast|వర్షం (?:లేకపోతే|పడకపోతే)|बारिश न हो|बारिश नहीं हो)/u.test(
        text,
      ) &&
      /(?:tomorrow|రేపు|कल)/u.test(text) &&
      /(?:call|ring|కాల్|ఫోన్|फोन|कॉल)/u.test(text) &&
      /(?:price|rate|ధర|రేటు|भाव|दाम)/u.test(text);
    const monitor =
      /^(?:watch (?:the )?local price|monitor (?:the )?local price|స్థానిక ధర గమనించు|स्थानीय भाव देखो)(?: |$)/u.test(text);
    if (/^(?:cancel (?:my )?market watch|మార్కెట్ అలర్ట్ రద్దు|मंडी अलर्ट रद्द)$/u.test(text)) {
      this.clear();
      const saved = keeper && owner ? keeper.of(owner).find((w) => w.farm) : undefined;
      return {
        text:
          keeper && owner && saved && keeper.cancel(saved.id, owner) && (await keeper.flush())
            ? say(lang, "Market watch cancelled.", "మార్కెట్ అలర్ట్ రద్దయింది.", "मंडी अलर्ट रद्द हुआ।")
            : say(lang, "No cancellation confirmed.", "రద్దు నిర్ధారణ కాలేదు.", "रद्द होने की पुष्टि नहीं हुई।"),
      };
    }
    const current = this.draft,
      suggestion = this.suggestion;
    this.clear();
    if (!dry && !monitor && !current) return;
    const cannot = say(lang, "No callback saved.", "కాల్ నమోదు కాలేదు.", "कॉल दर्ज नहीं हुई।");
    if (!owner || !keeper || !["en", "hi", "te"].includes(lang) || !owner.id || owner.id === "unknown")
      return { text: cannot };
    if (stop.test(text) || (/[?？]/u.test(words) && confirm.test(text))) return { text: cannot };
    if (!dry && !monitor && current && (current.expires < now || current.day !== isoDay(now)))
      return confirm.test(text) ? { text: cannot } : undefined;
    const draft: Draft =
      dry || monitor ? { mode: dry ? "dry" : "monitor", day: isoDay(now), expires: now + 90000 } : current!;
    if (!dry && !monitor && confirm.test(text)) {
      if (!draft.town || !draft.item || (draft.mode === "dry" && !draft.hour)) return { text: cannot };
      const at = draft.mode === "dry" ? inIndia(isoDay(now + 86400000), draft.hour + ":00") : now;
      if (!at) return { text: cannot };
      const order: FarmOrder = { town: draft.town, item: draft.item, mode: draft.mode, at };
      const saved = keeper.add({
        kind: "answer",
        owner,
        language: lang,
        about:
          order.town + " " + order.item + (order.mode === "dry" ? " price if forecast is dry" : " local price watch"),
        farm: order,
      });
      if (!saved || !(await keeper.flush())) {
        if (saved) keeper.cancel(saved.id, owner);
        return {
          text: say(
            lang,
            "Couldn't confirm a new task. Check your task list.",
            "కొత్త పని నిర్ధారణ కాలేదు. మీ పనులు చూడండి.",
            "नया काम पक्का नहीं हुआ। सूची देखिए।",
          ),
        };
      }
      return {
        saved: true,
        text: say(
          lang,
          "Saved. I’ll try once if the condition is met. Say cancel market watch to stop.",
          "నమోదైంది. షరతు నెరవేరితే ఒక్కసారి కాల్ చేస్తాను. ఆపడానికి మార్కెట్ అలర్ట్ రద్దు అనండి.",
          "दर्ज हुआ। शर्त पूरी हुई तो एक बार कॉल करूँगी। रोकने के लिए मंडी अलर्ट रद्द बोलें।",
        ),
      };
    }
    const towns = match(text, markets, true),
      items = match(text, crops);
    const nums: string[] = text.match(/\d+/g) ?? [];
    hours.forEach((list, i) => {
      if (list.some((n) => (" " + text + " ").includes(" " + n + " "))) nums.push(String(6 + i));
    });
    if (!dry && !monitor) {
      const replacement = text.replace(/^(?:actually |instead |change to |కాదు |बदलो )/u, "");
      const simple =
        markets.some((row) => row.some((v, i) => i !== 1 && normalize(v) === replacement)) ||
        crops.some((row) => row.some((v) => normalize(v) === replacement)) ||
        /^(?:at )?(?:[6-9]|10|11)(?: am)?$/u.test(replacement);
      if (!simple && !(nums.length === 1 && hours.some((row) => row.includes(replacement)))) return;
    }
    if (
      towns.length > 1 ||
      items.length > 1 ||
      nums.length > 1 ||
      nums.some((n) => +n < 6 || +n > 11) ||
      /cancel|don['’]?t call|do not|every|daily|\b(?:pm|p m|tonight|unless|before|after|instead of|next|week|or|minutes?|hours?)\b|evening|night|వద్దు|ప్రతి|సాయంత్రం|రాత్రి|లేదా|నిమిష|रोज|शाम|मत | या |मिनट|₹|%|:|below|above|కంటే|से कम/u.test(
        text,
      ) ||
      (draft.mode === "monitor" && nums.length)
    )
      return { text: invalid(lang) };
    if (
      monitor &&
      suggestion &&
      suggestion.expires > now &&
      /^(?:watch local price|स्थानीय भाव देखो|స్థానిక ధర గమనించు)$/u.test(text)
    ) {
      draft.town = suggestion.town;
      draft.item = suggestion.item;
    }
    if (towns[0]) draft.town = towns[0];
    if (items[0]) draft.item = items[0];
    if (nums[0]) draft.hour = +nums[0];
    this.draft = draft;
    if (!draft.town)
      return {
        text: say(
          lang,
          "Which market? Madanapalle, Mulakalacheruvu, Chittoor, Tirupati or Gondal?",
          "ఏ మార్కెట్? మదనపల్లె, ములకలచెరువు, చిత్తూరు, తిరుపతి లేదా గోండల్?",
          "कौन सी मंडी? मदनपल्ली, मुलकलचेरुवु, चित्तूर, तिरुपति या गोंडल?",
        ),
      };
    if (!draft.item)
      return {
        text: say(
          lang,
          "Which crop? Tomato, onion, potato or brinjal?",
          "ఏ పంట? టమాటా, ఉల్లి, బంగాళాదుంప లేదా వంకాయ?",
          "कौन सी फसल? टमाटर, प्याज, आलू या बैंगन?",
        ),
      };
    const product = marketName(draft.town, lang) + " " + label(draft.item, lang);
    const hourIST = new Date(now + 330 * minute).getUTCHours();
    if (draft.mode === "monitor" && (hourIST < 7 || hourIST >= 21)) {
      this.clear();
      return {
        text: say(
          lang,
          "Price watches start between 7 AM and 9 PM IST. Nothing saved.",
          "ఉదయం 7 నుంచి రాత్రి 9 లోపు అడగండి. నమోదు కాలేదు.",
          "सुबह 7 से रात 9 के बीच पूछें। दर्ज नहीं हुआ।",
        ),
      };
    }
    if (draft.mode === "monitor")
      return {
        text:
          product +
          say(
            lang,
            ". Check up to three times at half-hour intervals before 9 PM and call once only for a verified price today?",
            " ధరను రాత్రి 9 లోపు అరగంటకు ఒకసారి మూడు వరకు చూసి ఈరోజు ధర దొరికితే ఒకసారి కాల్ చేయనా?",
            " का भाव रात 9 से पहले आधे घंटे पर तीन बार तक देखकर आज का भाव मिलने पर एक बार कॉल करूँ?",
          ),
      };
    if (!draft.hour)
      return {
        text: say(
          lang,
          "What morning hour, from 6 to 11?",
          "ఉదయం 6 నుంచి 11 లోపు ఎన్ని గంటలకు?",
          "सुबह 6 से 11 के बीच कितने बजे?",
        ),
      };
    const time = draft.hour;
    return {
      text:
        product +
        say(
          lang,
          ". Tomorrow at " +
            time +
            " AM IST, call once only for a zero-rain forecast there? I’ll share that day’s local price if available.",
          " ధర. రేపు ఉదయం " + time + " గంటలకు అక్కడ వర్షం అంచనా సున్నా అయితే ఒక్కసారి కాల్ చేసి ఆ రోజు ధర దొరికితే చెప్పనా?",
          " का भाव। कल सुबह " + time + " बजे वहाँ शून्य बारिश के अनुमान पर एक बार कॉल करूँ और उपलब्ध होने पर उसी दिन का भाव बताऊँ?",
        ),
    };
  }
}

export function farmMessage(order: FarmOrder, row: Awaited<ReturnType<typeof localQuote>>, lang: string) {
  const topic = marketName(order.town, lang) + " " + label(order.item, lang);
  const rain =
    order.mode === "dry"
      ? say(
          lang,
          "Yr forecasts zero millimetres of rain today. ",
          "ఈరోజు వర్షం అంచనా సున్నా మిల్లీమీటర్లు. ",
          "आज बारिश का अनुमान शून्य मिलीमीटर है। ",
        )
      : "";
  if (!row)
    return (
      rain +
      topic +
      say(
        lang,
        ". I couldn't verify a unique local price today.",
        " ఈరోజు స్థానిక ధర నిర్ధారణ కాలేదు.",
        " का आज का स्थानीय भाव सत्यापित नहीं हुआ।",
      )
    );
  const amount = rupees(row.modal);
  return (
    rain +
    topic +
    ", " +
    row.grade +
    say(
      lang,
      ", today's modal price is " + amount + " per quintal according to Mandi Bhav India.",
      ", ఈరోజు మండీ భావ్ ఇండియా ప్రకారం క్వింటాలుకు సాధారణ ధర " + amount + ".",
      ", मंडी भाव इंडिया के अनुसार आज का सामान्य भाव " + amount + " प्रति क्विंटल।",
    )
  );
}
