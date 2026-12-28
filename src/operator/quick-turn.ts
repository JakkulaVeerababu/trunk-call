import { LANGUAGES, type Language } from "../config.ts";
import { clearlySpeaks, tokens } from "../turn-taking.ts";
import { englishLetters } from "./letters.ts";
import { localForecast, nativeWeather } from "./native-weather.ts";
import type { Task } from "./navigator.ts";

const scheduledDays = [
  ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  ["ఆదివారం", "సోమవారం", "మంగళవారం", "బుధవారం", "గురువారం", "శుక్రవారం", "శనివారం"],
  ["रविवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार", "शुक्रवार", "शनिवार"],
] as const;

/** Localize only our own exact timetable and forecast sentences. Any new
 * format goes through the ordinary checked translation path. */
export function quickWords(checked: string, lang: string, source: string): string | null {
  const te = lang === "te";
  const timetable =
    /^([a-zA-Z .()-]{1,70}), train (\d{5}), leaves ([a-zA-Z .()-]{1,95}) at ((?:[01]\d|2[0-3]):[0-5]\d)\. It runs (daily|on [a-zA-Z, ]+)\.$/.exec(
      checked,
    );
  if ((te || lang === "hi") && timetable && source === "etrain.info") {
    const [, name, number, place, clock, weekly] = timetable;
    const days = weekly!
      .slice(3)
      .split(", ")
      .map((day) => scheduledDays[te ? 1 : 2][scheduledDays[0].findIndex((d) => d === day)]);
    if (weekly !== "daily" && days.some((d) => !d)) return null;
    const runs = weekly === "daily" ? (te ? "ప్రతి రోజు" : "रोज़") : days.join(", ");
    return te
      ? name +
          " రైలు నంబరు " +
          number +
          ", " +
          place +
          " నుంచి " +
          runs +
          " " +
          clock +
          "కి బయలుదేరుతుంది. ఇది ప్రభుత్వేతర eTrain సమయ పట్టిక ప్రకారం."
      : name +
          " गाड़ी नंबर " +
          number +
          ", " +
          place +
          " से " +
          runs +
          " " +
          clock +
          " बजे चलती है। यह गैर सरकारी eTrain की समय सारणी है।";
  }
  const forecast =
    /^On [A-Za-z]+, (\d{1,2} [A-Za-z]+), (?:(\d+(?:\.\d+)?) mm of rain is expected|no rain is expected) in ([A-Za-z,. ()-]{1,135})\. The temperature will be between (-?\d+) and (-?\d+) degrees\.$/.exec(
      checked,
    );
  if (forecast && source.startsWith("Yr,")) {
    const [, date, mm, place, low, high] = forecast;
    if (!te && lang !== "hi") return localForecast(lang, date!, mm, place!, low!, high!);
    return te
      ? date +
          "న " +
          place +
          "లో " +
          (mm ? mm + " మిల్లీమీటర్ల వర్షం కురిసే అవకాశం ఉంది." : "వర్ష సూచన లేదు.") +
          " Yr అంచనా ప్రకారం ఉష్ణోగ్రత " +
          low +
          " నుంచి " +
          high +
          " డిగ్రీల మధ్య ఉంటుంది."
      : date +
          " को " +
          place +
          " में " +
          (mm ? mm + " मिलीमीटर बारिश होने का अनुमान है।" : "बारिश का अनुमान नहीं है।") +
          " Yr के अनुसार तापमान " +
          low +
          " से " +
          high +
          " डिग्री के बीच रहेगा।";
  }
  return null;
}

const plain = (s: string) =>
  s
    .normalize("NFC")
    .trim()
    .toLowerCase()
    .replace(/[.!?।,]+$/u, "")
    .replace(/\s+/g, " ");
const accents: Record<string, string[]> = {
  te: ["తెలుగులో", "తెలుగు లో", "तेलुगु", "telugulo", "telugu lo", "telugu lone", "telugu mein", "telugu me"],
  hi: ["हिंदी", "हिन्दी में", "हिंदी में", "हिंदी मे", "హిందీ", "హిందీలో", "hindi mein", "hindi me"],
  en: ["अंग्रेज़ी", "अंग्रेजी", "इंग्लिश", "ఇంగ్లీషులో", "ఇంగ్లీష్", "ఇంగ్లీష్ లో", "ఇంగ్లీష్‌లో", "english lo"],
  ta: ["தமிழில்", "தமிழ்ல"],
  kn: ["ಕನ್ನಡದಲ್ಲಿ"],
  ml: ["മലയാളത്തിൽ"],
  mr: ["मराठीत", "मराठीमध्ये"],
  gu: ["ગુજરાતીમાં"],
  bn: ["বাংলায়", "বাংলাতে"],
  pa: ["ਪੰਜਾਬੀ ਵਿੱਚ", "ਪੰਜਾਬੀ ਚ"],
  od: ["ଓଡ଼ିଆରେ", "ଓଡିଆରେ"],
};

/** Only a complete language request changes the voice by name. A query about
 * English classes or the Telugu Express remains an ordinary query. */
export function namedLanguage(words: string): Language | undefined {
  const name = plain(words)
    .replace(
      /^(?:please |can you |could you )?(?:switch to |change to |speak in |speak |reply in |answer in |talk in |continue in |in )?/,
      "",
    )
    .replace(/(?: please| ప్లీజ్| అండి)$/, "")
    .replace(
      /(?: చెప్పండి| చెప్పు| మాట్లాడు| మాట్లాడండి| మాట్లాడగలరా| में बोलो| बोलो| बोलिए| बताइए| chep+u| chep+andi| matladu| matladandi| maatlaadandi| bolo| boliye| பேசுங்கள்| பேசுங்க| சொல்லுங்க| ಮಾತನಾಡಿ| ಹೇಳಿ| സംസാരിക്കൂ| പറയൂ| बोला| सांगा| બોલો| કહો| বলুন| বলো| ਬੋਲੋ| ਦੱਸੋ| କୁହନ୍ତୁ)$/u,
      "",
    );
  return LANGUAGES.find((l) =>
    [l.english.toLowerCase(), l.native, ...(accents[l.id] ?? [])].some((alias) => alias.normalize("NFC") === name),
  );
}

/** Distinct scripts with more than a place name. Hindi and Marathi share
 * Devanagari. Preserve a selected Marathi voice unless explicitly requested. */
export function writtenLanguage(words: string, current: Language): Language | undefined {
  const letters = words.match(/\p{L}/gu) ?? [];
  const dominates = (script: RegExp) =>
    letters.filter((x) => script.test(x)).length >= Math.max(5, 0.65 * letters.length);
  if (words.trim().split(/\s+/).length < 2) return;
  const id = dominates(/\p{Script=Telugu}/u)
    ? "te"
    : current.id !== "mr" &&
        dominates(/\p{Script=Devanagari}/u) &&
        /(?:क्या|कब|की|का|कहाँ|है|में|बताओ|बताएं|करो|कितना|कितनी|कैसे)/u.test(words)
      ? "hi"
      : current.id !== "en" &&
          /^(?:what (?:is|time|are|does)|which (?:market|train|station)|how (?:do|much|many|can)|where (?:can|is)|when (?:does|is|will)|will it|tell me (?:the|about))\s/i.test(
            words,
          ) &&
          dominates(/\p{Script=Latin}/u)
        ? "en"
        : undefined;
  if (id) return id !== current.id ? LANGUAGES.find((l) => l.id === id) : undefined;
  if (dominates(/\p{Script=Devanagari}/u) && /(?:आहे|सांगा|पाऊस|किती|होईल|कोणत्या)/u.test(words))
    return current.id !== "mr" ? LANGUAGES.find((l) => l.id === "mr") : undefined;
  // For other unique scripts use the same threshold as the phone line. Two
  // named places in the same script are not a request to change languages.
  return LANGUAGES.find(
    (l) => l.id !== current.id && !["en", "te", "hi", "mr"].includes(l.id) && clearlySpeaks(l, words),
  );
}

export { questionAfterStop, stopRequest } from "./interruptions.ts";

const wordSet = (words: string) => new Set(tokens(words));
const CALL = wordSet("call calls phone ring callback కాల్ ఫోన్ ఫోను ఫోన్లు కాల్బ్యాక్ कॉल फोन फ़ोन कॉलबैक");
const DO =
  wordSet(`చేయండి చెయ్యండి చేయి చెయ్యి చెయ్ చేయ్ చేసెయ్ చేసేయండి చేసేయ్ చెయ్యవా చేయవా చేయగలవా చేయగలరా చేస్తావా చేస్తారా కొట్టు కొట్టండి cheyyandi cheyandi cheyyi cheyi chey
  करो करें करिए करना करिएगा कीजिए कीजिये कीजिएगा दो दीजिए देना लगाओ लगाना karo karen karna`);
const DO_NOT = wordSet("చేయకండి చెయ్యకండి చేయకు చెయ్యకు చేయొద్దు చెయ్యొద్దు చేయవద్దు cheyyakandi cheyoddu मत don't dont not never");
/** Words around such a request that change nothing about it. A time, a number or a condition is not among them. */
const AROUND =
  wordSet(`ok okay yes yeah sure please no then so once when whenever after you u have has get got find found the that this an a answer answers update updates result results information info details news comes come came is are ready done available it its with again later me back just can could will would i i'll hang up now and to know
  సరే సరేనండి ఓకే అలాగే అవును లేదు కాదు పర్వాలేదు అది అదే ఆ ఈ ఇది దాని దాన్ని దానికి నాకు నాకే మళ్ళీ మళ్లీ మల్లీ మళ్ళి తిరిగి తర్వాత తరువాత అప్పుడు అప్డేట్ అప్డేట్స్ సమాచారం జవాబు సమాధానం ఆన్సర్ ఇన్ఫర్మేషన్ రిజల్ట్ ఫలితం విషయం వివరాలు వచ్చిన వచ్చాక వస్తే వచ్చినప్పుడు రాగానే వెంటనే దొరికితే దొరికిన దొరికాక దొరకగానే తెలిసిన తెలిస్తే తెలిశాక తెలియగానే తెలుసుకుని తెలుసుకొని చూసి చూసిన కనుక్కుని కనుక్కొని అయిన అయితే అయ్యాక అయిపోయాక మీరు మీరే నువ్వు నువ్వే దయచేసి ప్లీజ్ బ్యాక్ ఒకసారి అండి tirigi malli naaku naku tarvata taruvata
  ठीक है हाँ हां जी अच्छा नहीं मुझे मुझको वापस वापिस फिर से दोबारा दुबारा बाद में तब जब जवाब जानकारी अपडेट उत्तर रिजल्ट मिलने मिल मिले मिलते मिलें ही जाए जाये जाएगा पर आने आए आ आते के का की को पता चले चलने चलते तो आप तुम उसके इसके कृपया प्लीज़ प्लीज बैक एक बार यह वह वो ये कर तैयार हो wapas vapas phir mujhe`);
/** "Search, and then call me." With one of these the call word needs its own verb, because a phone can be searched for too. */
const SEARCHING = wordSet("వెతికి వెతికిన వెతికాక వెతికితే వెతుకుతూ చూసాక చూశాక కనుక్కున్నాక ढूंढकर ढूँढकर ढूंढ़कर ढूँढ़कर खोजकर");
const LINKS = wordSet("back బ్యాక్ మళ్ళీ మళ్లీ తిరిగి నాకు बैक वापस वापिस फिर से मुझे कर");
/** "Hang up and call me back": the first half is not the request. */
const HANGING_UP =
  /(?:కాల్|ఫోన్|ఫోను|call|phone) (?:కట్|ఎండ్|ఆఫ్|cut) (?:చే|చెయ్|che)[\p{L}\p{M}]*|(?:ఫోన్|ఫోను) పెట్టే[\p{L}\p{M}]*|\bcut the (?:call|phone)\b|(?:फोन|फ़ोन|कॉल) (?:को )?(?:(?:रख|काट|कट|बंद|बन्द) (?:कर )?(?:कर|दो|दे|दीजिए|दीजिये|देना|करो|करिए|कीजिए)|रखकर|काटकर|रखो|काटो|रखिए|काटिए)(?![\p{L}\p{M}])/gu;

/** "Do not call me back." */
export const refusesCall = (text: string): boolean => tokens(text).some((word) => DO_NOT.has(word));

/** They speak of being rung, whatever else they say with it. */
export function asksForCall(text: string): boolean {
  const said = tokens(text.replace(HANGING_UP, " "));
  if (said.includes("కట్") || said.includes("cut")) return false;
  return (
    said.some((word) => CALL.has(word)) &&
    (said.some((word) => DO.has(word) || DO_NOT.has(word)) || (said.includes("me") && !said.includes("give")))
  );
}

/** Every word has to belong to such a request. No substring matches, loose yes/no interpretation or inference from silence. */
export function returnChoice(text: string): "accept" | "decline" | null {
  if (/[?？]\s*$/u.test(text) && !/వా\s*[?？]\s*$|రా\s*[?？]\s*$/u.test(text)) return null;
  const said = tokens(text.normalize("NFC").toLowerCase().replace(HANGING_UP, " "));
  if (
    !said.length ||
    said.length > 18 ||
    !said.every(
      (word) =>
        CALL.has(word) ||
        DO.has(word) ||
        DO_NOT.has(word) ||
        AROUND.has(word) ||
        SEARCHING.has(word) ||
        word === "వద్దు" ||
        word === "do",
    )
  )
    return null;
  const call = said.findIndex((word) => CALL.has(word));
  if (call < 0) return null;
  const last = said.at(-1)!;
  if (said.some((word) => SEARCHING.has(word))) {
    // Which part a "no" belongs to is not for a list of words to say.
    if (said.some((word) => DO_NOT.has(word) || word === "వద్దు" || word === "नहीं")) return null;
    return said.some((word, at) => CALL.has(word) && DO.has(said.slice(at + 1).find((next) => !LINKS.has(next)) ?? ""))
      ? "accept"
      : null;
  }
  // "No, call me back" agrees. "Do not call me back" and "వాపస్ call नहीं करना" refuse.
  if (
    said.some((word) => DO_NOT.has(word)) ||
    said.slice(call).includes("नहीं") ||
    last === "వద్దు" ||
    /^(?:no callback|no call back)$/.test(said.join(" "))
  )
    return "decline";
  if (said.includes("వద్దు") && !said.some((word) => DO.has(word))) return "decline";
  const all = said.join(" ");
  // "I will call back later" and "मुझे कॉल करना है": the caller is the one who will call.
  if (
    /करना (?:है|हो)/u.test(all) ||
    (!said.includes("me") && said.slice(0, call).some((word) => word === "i" || word === "i'll"))
  )
    return null;
  if (said.some((word) => DO.has(word))) return "accept";
  // English has no separate verb: "call me back when you get the answer".
  return said.includes("me") || (/\bcall back\b/.test(all) && !said.includes("later")) ? "accept" : null;
}

const localNames = new Map([
  ["విశాఖపట్నం", "Visakhapatnam"],
  ["విజయవాడ", "Vijayawada"],
  ["హైదరాబాద్", "Hyderabad"],
  ["సికింద్రాబాద్", "Secunderabad"],
  ["తిరుపతి", "Tirupati"],
  ["వైజాగ్", "Visakhapatnam"],
  ["చిత్తూరు", "Chittoor"],
  ["మదనపల్లె", "Madanapalle"],
  ["గుంటూరు", "Guntur"],
  ["జంగారెడ్డిగూడెం", "Jangareddigudem"],
  ["ఏలూరు", "Eluru"],
  ["दिल्ली", "Delhi"],
  ["नई दिल्ली", "New Delhi"],
  ["मुंबई", "Mumbai"],
  ["हैदराबाद", "Hyderabad"],
  ["विशाखापत्तनम", "Visakhapatnam"],
  ["लखनऊ", "Lucknow"],
  ["पटना", "Patna"],
]);
const services = new Map([
  ["గోదావరి", "Godavari"],
  ["చార్మినార్", "Charminar"],
  ["గౌతమి", "Gautami"],
  ["गोदावरी", "Godavari"],
  ["चारमीनार", "Charminar"],
  ["पुष्पक", "Pushpak"],
]);

// These patterns only match whole, public, descriptive questions. A query
// about cost, eligibility, a scheduled call or a private account still goes
// through normal planning. Search the named subject without inventing facts.
function publicSubject(input: string): Task | null {
  const phrase = input.replace(/[‌‍]/gu, "").replace(/[,，]/g, " ").replace(/\s+/g, " ").trim();
  const topic =
    /^(?:tell me about |what is |who is |(?:దాని గురించి వదిలేసి |అది కాదు |వద్దు కానీ )?)([a-zA-Z]{2,28}|[\p{Script=Telugu}]{2,28}) (?:tech in telugu|టెక్ ఇన్ తెలుగు)(?: ఛానల్| channel)?(?: గురించి(?: చెప్పు| చెప్పండి)?| అంటే ఎవరు| ఎవరు)?$/iu.exec(
      phrase,
    );
  if (topic && !/^(?:call|contact|private|price|ఫోన్|ధర|కాల్|రేపు|నాకు)$/iu.test(topic[1]!)) {
    const first = englishLetters(topic[1]!);
    if (/^[a-z]{2,35}$/i.test(first))
      return { siteId: "web", readOnlyWeb: true, goal: "What is the " + first + " Tech in Telugu channel known for?" };
  }
  const model = phrase
    .replace(/^(?:tell me about |what are the specifications of |specifications of |లెనోవో (?:ఆ )?(?=లెనోవో ))/iu, "")
    .replace(/(?: గురించి(?: చెప్పు| చెప్పండి)?| specifications| specs| के बारे में बताओ)$/iu, "")
    .replace(/లెనోవో|लेनोवो/gu, "Lenovo")
    .replace(/ఎల్[ ]?ఓ[ ]?క్యూ|ఎల్ఓక్యూ|एल ओ क्यू/gu, "LOQ")
    .replace(/రైజ[ె]?న్|राइज़ेन/gu, "Ryzen")
    .replace(/ఆర్టీఎక్స్|ఆర్ టీ ఎక్స్|आरटीएक्स/gu, "RTX")
    .replace(/ల్యాప్టాప్|लैपटॉप/gu, "laptop");
  const match =
    /^(Lenovo LOQ|Asus TUF|HP Victus|Acer Nitro|Dell G\d{1,2}) (Ryzen [3579]|(?:Intel )?Core i[3579]) (?:NVIDIA )?(?:GeForce )?RTX ?([2345]0[56789]0)(?: laptop)?$/i.exec(
      model,
    );
  if (!match) return null;
  return {
    siteId: "web",
    readOnlyWeb: true,
    goal:
      "What are the specifications of the " +
      match[1] +
      " " +
      match[2] +
      " RTX " +
      match[3] +
      " laptop? Verify the exact processor and graphics configuration.",
  };
}

/** An explicit restart alone does not authorize an action. Only a fully
 * parsed, read-only public subject may replace a running search locally. */
export function changedSubject(input: string): Task | null {
  const body = input
    .normalize("NFC")
    .trim()
    .replace(/[?!.।]+$/u, "")
    .replace(/\s+/gu, " ");
  const next = body.replace(
    /^(?:(?:no[,. ]+)?(?:i meant|forget that|leave that|never mind|instead|i mean)|(?:అది |దాని గురించి )?(?:కాదు|వద్దు|వదిలేయి|వదిలేసి|వదిలేయండి)|(?:नहीं[,. ]+)?(?:मेरा मतलब|उसे छोड़ दो|वो छोड़ो))[,.। ]+/iu,
    "",
  );
  return next !== body && body.length <= 160 ? publicSubject(next) : null;
}

/** This parses requests, never the facts themselves. Times and weather still
 * have to pass the ordinary page, station, date and evidence checks. */
export function quickTask(input: string): Task | null {
  const s = input
    .normalize("NFC")
    .trim()
    .replace(/[?!.।]+$/u, "")
    .replace(/\s+/g, " ");
  if (s.length > 145) return null;
  const regional = nativeWeather(s);
  if (regional) return regional;
  // Code-switched day and place. Resolve only known towns and complete questions.
  // Multiple dates, reminders and conditional calls must keep their full context.
  const mixedWeather =
    /^(आज|कल|aaj|kal|రేపు|ఈరోజు|repu|ivala|today|tomorrow) (.+?)(?: में| mein| me| lo|లో| లో) (?:rain (?:పడుతుందా|వస్తుందా|होगी|hogi)|weather (?:कैसा रहेगा|kaisa rahega|ఎలా ఉంటుంది|ఎలా ఉంది)|వర్షం (?:వస్తుందా|పడుతుందా)|बारिश होगी|barish hogi|baarish hogi|mausam kaisa rahega)$/iu.exec(
      s,
    );
  if (mixedWeather) {
    const raw = mixedWeather[2]!.trim();
    const place =
      localNames.get(raw) ?? [...localNames.values()].find((name) => name.toLowerCase() === raw.toLowerCase());
    if (place) {
      const day = /^(?:कल|kal|రేపు|repu|tomorrow)$/iu.test(mixedWeather[1]!) ? "tomorrow" : "today";
      return {
        siteId: "villageweather",
        goal: "Weather and rain forecast in " + place + " " + day + "?",
        search: place,
        local: raw,
      };
    }
  }
  // Preserve an explicit channel name or hardware configuration intact.
  // A request for specifications is not permission to start tracking a price.
  const named = publicSubject(s) ?? changedSubject(s);
  if (named) return named;
  const from =
    /^([^\s]+) (?:ఎక్స్[‌‍]?ప్రెస్|एक्सप्रेस) (.+?) (?:నుంచి|నుండి|से) (?:ఎన్ని గంటలకు బయలుదేరుతుంది|ఎప్పుడు బయలుదేరుతుంది|కదులుతుంది|कितने बजे चलती है|कितने बजे निकलती है|कब निकलती है)$/u.exec(
      s,
    );
  const english =
    /^(?:when|what time) does (?:the )?([a-z]+(?: [a-z]+)? express|(?:train )?\d{5}) (?:leave|depart)(?: from)? ([a-z]+(?: [a-z]+){0,2})$/i.exec(
      s,
    );
  const train =
    english?.[1]?.replace(/^train /i, "") ??
    (from && services.has(from[1]!) ? services.get(from[1]!) + " Express" : undefined);
  const station = english?.[2] ?? (from ? localNames.get(from[2]!) : undefined);
  if (
    train &&
    station &&
    !/\b(?:and|now|on|today|tonight|tomorrow|for|via|to|at|late|from|this|next|every|yesterday|daily|morning|evening|scheduled|live|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.test(
      station,
    )
  ) {
    return {
      siteId: "etrain",
      goal: "What time does " + train + " depart from " + station + " on its regular timetable?",
      train: { train, from: station, to: "" },
    };
  }
  const weather =
    /^(?:what(?:'s| is) the (?:weather|forecast)|weather|will it rain|is it going to rain|is rain expected) in ([a-z]+(?: [a-z]+)?) (today|tomorrow)$/i.exec(
      s,
    );
  const telugu =
    /^(నేడు|ఈరోజు|ఈ రోజు|రేపు) (.+?)(?: లో|లో) (?:వర్షం (?:వస్తుందా|పడుతుందా|కురుస్తుందా|ఉంటుందా)|వాతావరణం ఎలా (?:ఉంది|ఉంటుంది)|weather ఎలా (?:ఉంది|ఉంటుంది))$/u.exec(
      s,
    );
  const mixed =
    /^(ivala|eeroju|ee roju|repu|today|tomorrow) ([a-z]+(?: [a-z]+)?)(?: lo)? (?:weather ela (?:undi|undhi|untundi|untundhi)|(?:rain|varsham|vaana) (?:padutunda|paduthunda|vastunda|untunda))$/i.exec(
      s,
    );
  const hindi = /^(आज|कल) (.+?) में (?:बारिश होगी|मौसम कैसा रहेगा)$/u.exec(s);
  const village = weather?.[1] ?? mixed?.[2]?.replace(/ lo$/i, "") ?? localNames.get(telugu?.[2] ?? hindi?.[2] ?? "");
  if (
    village &&
    !/\b(?:and|now|or|near|today|tomorrow|next|since|after|before|every|on|to|for|until)\b/i.test(village)
  ) {
    const day =
      weather?.[2]?.toLowerCase() ??
      (telugu?.[1] === "రేపు" || hindi?.[1] === "कल" || /^(?:repu|tomorrow)$/i.test(mixed?.[1] ?? "")
        ? "tomorrow"
        : "today");
    return {
      siteId: "villageweather",
      goal: "Weather and rain forecast in " + village + " " + day + "?",
      search: village,
      local: telugu?.[2] ?? hindi?.[2] ?? village,
    };
  }
  return null;
}

const AGAIN =
  /^(?:(?:ok|okay|sorry|please|సరే|సారీ|ప్లీజ్|दीदी|भैया|प्लीज़|प्लीज|अच्छा) )*(?:(?:can you |could you )?(?:say|tell(?: me)?|repeat)(?: (?:it|that|the answer|the price))?(?: once(?: more| again)| again| one more time)|(?:can you |could you )?repeat(?: (?:it|that|the answer|the price))?|come again|pardon(?: me)?|what did you say|(?:ఇది |అది |దాన్ని )?(?:మళ్ళీ|మళ్లీ|ఇంకోసారి|ఇంకొకసారి|మరోసారి|మరొకసారి|తిరిగి)(?: ఒకసారి)? (?:చెప్పు|చెప్పండి|చెప్పవా|చెప్తారా|చెబుతారా|చెప్పగలరా)|ఏమన్నారు|ఏం చెప్పారు|(?:फिर से|फिर|दोबारा|दुबारा|एक बार फिर|एक बार और|वापस)(?: से)?(?: एक बार)? (?:बोलो|बोलिए|बताओ|बताइए|बताना|कहो|कहिए|बोल दो|बता दो)|क्या कहा(?: आपने)?)(?: (?:please|ప్లీజ్|అండి|प्लीज़|प्लीज|जी))*$/iu;
/** "Say it again." The checked answer is still there, so nothing has to be thought about. */
export const wantsRepeat = (words: string): boolean =>
  /^(?:(?:please|సరే|అది|adi) )?(?:malli+|mal+ee|inko ?sari|మళ్ళీ|మళ్లీ)(?: (?:okka ?sari|okasari|ఒక్కసారి|ఒకసారి))? (?:chep+u|chep+andi|chep+ava|చెప్పండి|చెప్పు)(?: please| అండి)?$/iu.test(
    plain(words),
  ) ||
  AGAIN.test(
    words
      .normalize("NFC")
      .replace(/[.,!?।]+/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
