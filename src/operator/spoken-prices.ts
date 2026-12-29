import { englishLetters } from "./letters.ts";
import { label, mandiRow, rupees, stateDate } from "./market-data.ts";
import { indicDigits, numbersOff } from "./numbers.ts";
import { sound } from "./sound.ts";

/** Mandi tables use integer paise. Preserve the scale of every column all the way to speech. */
const amount = (raw?: string) => (raw ? Math.round(Number(raw.replaceAll(",", "")) * 100) : undefined);
const digits = String.raw`(\d[\d,]*\d(?:\.\d{1,2})?|\d(?:\.\d{1,2})?)`;
const INR = String.raw`(?:₹|Rs\.?|INR)\s*`;
const money = INR + digits;
const column = (name: string) =>
  new RegExp(name + String.raw`(?:(?!\b(?:min|minimum|max|maximum|modal|range)\b)[^\d₹.;]){0,75}?` + money, "iu");
const minimum = column(String.raw`\bmin(?:imum)?\b`);
const maximum = column(String.raw`\bmax(?:imum)?\b`);
const modal = column(String.raw`\bmodal\b(?!\s*,\s*range)`);
const trailing = new RegExp(money + String.raw`\s*(?:per quintal\s*)?\(?(?:min, max and )?modal\b`, "iu");
const range = new RegExp(money + String.raw`\s*(?:[–—-]|to)\s*(?:` + INR + ")?" + digits, "iu");
const perKg = new RegExp(money + String.raw`\s*(?:/|per\s+)k(?:g|ilo(?:gram)?)\b`, "iu");
function columns(answer: string) {
  const pair = range.exec(answer);
  return {
    min: amount(minimum.exec(answer)?.[1] ?? pair?.[1]),
    max: amount(maximum.exec(answer)?.[1] ?? pair?.[2]),
    modal: amount(modal.exec(answer)?.[1] ?? trailing.exec(answer)?.[1]),
    kilo: amount(perKg.exec(answer)?.[1]),
  };
}

/** Match the selling market, including compound names and parenthetical aliases.
 * A district and the town that lacks a price can both occur in the same sentence. */
function markets(answer: string) {
  // Do not attribute the price to the town explicitly lacking a quote.
  const source = answer.replace(/^[^;]*\bhas no current\b[^;]*;\s*/i, "");
  return [
    ...source.matchAll(
      /\b(?!(?:No|Any|The|This|That|A|Local|Nearest|Nearby|Wholesale|Retail|Usual) )((?:(?!(?:At|In|From|The|On|Of) )[A-Z][A-Za-z.'-]* ){0,3}[A-Z][A-Za-z.'-]*)(?:\s*\(([^()]{1,44})\))?\s+([Mm]andi|[Mm]arket|Uzhavar Sandhai)\b(?! Bhav)/g,
    ),
  ];
}
const district = /^(?:district|జిల్లా|ज़िल|जिल|மாவட்ட|ಜಿಲ್ಲ|ജില്ല|জেলা|જિલ્લ|ਜ਼ਿਲ|ਜਿਲ|ଜିଲ୍ଲା)/iu;
const nearSound = (name: string) =>
  sound(name)
    .replace(/gaon$/, "gav")
    .replace(/ch/g, "s")
    .replace(/ng/g, "n")
    .replace(/g/g, "k")
    .replace(/d/g, "t")
    .replace(/b/g, "p")
    .replace(/m/g, "n")
    .replace(/[aeiou]/g, "");
function namesMarket(spoken: string, name: string) {
  const words = spoken.split(/[^\p{L}\p{M}]+/u);
  const explicitMarket = /^(?:mandi|market|మార్కెట్|మండి|मंडी|मंडई|மண்டி|சந்தை|ಮಾರುಕಟ್ಟೆ|മാർക്ക|বাজার|મંડી|માર્કેટ|ਮੰਡੀ|ମଣ୍ଡି)/iu;
  const count = name.split(" ").length;
  const key = nearSound(name);
  return words.some((_, i) => {
    if (district.test(words[i + count] ?? "")) return false;
    const phrase = words.slice(i, i + count).join(" ");
    if (/^[a-z ]+$/iu.test(phrase)) return sound(phrase) === sound(name);
    const heard = englishLetters(phrase);
    // Endings vary. A name used only as the district is insufficient.
    return (
      sound(heard).startsWith(sound(name)) ||
      ((key.length >= 3 || explicitMarket.test(words[i + count] ?? "")) && nearSound(heard) === key)
    );
  });
}

const columnNames = {
  min: /\bmin(?:imum)?\b|किमान|न्यूनतम|కనిష్ఠ|కనీస|குறைந்தபட்ச|ಕನಿಷ್ಠ|കുറഞ്ഞ|সর্বনিম্ন|લઘુત્તમ|ਘੱਟੋ ਘੱਟ|ସର୍ବନିମ୍ନ/iu,
  max: /\bmax(?:imum)?\b|कमाल|अधिकतम|గరిష్ఠ|గరిష్ట|அதிகபட்ச|ಗರಿಷ್ಠ|കൂടിയ|সর্বোচ্চ|મહત્તમ|ਵੱਧ ਤੋਂ ਵੱਧ|ସର୍ବାଧିକ/iu,
  modal: /\bmodal\b|मोडल|మోడల్|மோடல்|மாடல்|ಮೋಡಲ್|മോഡൽ|মোডাল|મોડલ|ਮੋਡਲ|ମୋଡାଲ/iu,
};
const kilo = /\b(?:kg|kilo(?:gram)?)\b|किलो|కిలో|கிலோ|ಕಿಲೋ|കിലോ|কিলো|কেজি|કિલો|ਕਿਲੋ|କିଲୋ/u;
const mismatch =
  "Keep every price with its checked column and unit. Use digits for the modal price, minimum and maximum.";

/** Run the same deterministic checks on a live translation and a saved call. */
export function marketPriceOff(spoken: string, answer: string, now = new Date()): string | null {
  return isMandiPrice(answer) ? (numbersOff(spoken, answer, now) ?? marketColumnsOff(spoken, answer)) : null;
}

const isMandiPrice = (answer: string) =>
  /₹|\b(?:Rs|INR)\b/i.test(answer) && /\b(?:mandi|modal|quintal|sandhai)\b/i.test(answer);

/** The live path already checked numbers for every type of answer. */
export function marketColumnsOff(spoken: string, answer: string): string | null {
  if (!isMandiPrice(answer)) return null;
  const named = markets(answer);
  if (named.length > 1) return null; // comparisons have their own structured readback
  const facts = columns(answer);
  const market = named[0]?.[1];
  if (market && !namesMarket(spoken, market))
    return "Say the price is from " + market + " mandi. A district name alone does not identify the market.";
  if (!facts.modal && !facts.min && !facts.max) return null;
  const text = indicDigits(spoken.normalize("NFC"));
  const prices = [...text.matchAll(new RegExp(digits, "g"))];
  const heard = prices.map((m) => amount(m[1]));
  if (facts.modal && !heard.includes(facts.modal)) {
    // Stating just the conversion is fine. A high or low accompanied by the
    // conversion must not be passed off as the usual per-quintal amount.
    if (
      !facts.kilo ||
      !heard.includes(facts.kilo) ||
      !kilo.test(text) ||
      (facts.min && heard.includes(facts.min)) ||
      (facts.max && heard.includes(facts.max))
    )
      return mismatch;
  }
  if (facts.min && facts.max && facts.min !== facts.max) {
    const lo = heard.indexOf(facts.min),
      hi = heard.indexOf(facts.max);
    const incomplete = lo < 0 !== hi < 0;
    if (incomplete && (lo < 0 ? facts.max : facts.min) !== facts.modal) return mismatch;
    if (lo >= 0 && hi >= 0 && lo > hi && !(columnNames.max.test(text) && columnNames.min.test(text))) return mismatch;
  }
  let last = 0;
  for (const m of prices) {
    const prefix = text.slice(last, m.index);
    const value = amount(m[1]);
    for (const key of ["min", "max", "modal"] as const) {
      if (
        facts[key] &&
        (columnNames[key].test(prefix) || Object.values(voices).some((v) => prefix.includes(v[key]))) &&
        value !== facts[key]
      )
        return mismatch;
    }
    if (Object.values(voices).some((v) => prefix.includes(v.approxKg)) && value !== facts.kilo) return mismatch;
    const suffix = text.slice(m.index + m[0].length);
    if (/^\s*(?:rupees?\s*)?(?:per\s+|\/)k(?:g|ilo(?:gram)?)\b/iu.test(suffix) && value !== facts.kilo) return mismatch;
    if (/^\s*(?:rupees?\s*)?(?:per\s+|\/)quintal\b/iu.test(suffix) && value === facts.kilo) return mismatch;
    last = m.index + m[0].length;
  }
  return null;
}

interface Voice {
  crops: [string, string, string, string];
  gap: string;
  mandi: string;
  quintal: string;
  min: string;
  max: string;
  modal: string;
  approxKg: string;
  source: string;
}
const voices: Record<string, Voice> = {
  en: {
    crops: ["Onion", "Brinjal", "Tomato", "Potato"],
    gap: "I couldn't verify a local price.",
    mandi: "mandi",
    quintal: "per quintal",
    min: "minimum",
    max: "maximum",
    modal: "modal price",
    approxKg: "Per kilogram, about",
    source: "Source",
  },
  hi: {
    crops: ["प्याज़", "बैंगन", "टमाटर", "आलू"],
    gap: "स्थानीय भाव की पुष्टि नहीं हुई।",
    mandi: "मंडी",
    quintal: "प्रति क्विंटल",
    min: "न्यूनतम",
    max: "अधिकतम",
    modal: "सबसे आम भाव",
    approxKg: "प्रति किलो लगभग",
    source: "स्रोत",
  },
  te: {
    crops: ["ఉల్లిపాయ", "వంకాయ", "టమాటా", "బంగాళాదుంప"],
    gap: "స్థానిక ధరను నిర్ధారించలేకపోయాను.",
    mandi: "మార్కెట్",
    quintal: "క్వింటాలుకు",
    min: "కనిష్ఠ ధర",
    max: "గరిష్ఠ ధర",
    modal: "ఎక్కువగా పలికిన ధర",
    approxKg: "కిలోకు సుమారు",
    source: "మూలం",
  },
  ta: {
    crops: ["வெங்காயம்", "கத்திரிக்காய்", "தக்காளி", "உருளைக்கிழங்கு"],
    gap: "உள்ளூர் விலையை உறுதிப்படுத்த முடியவில்லை.",
    mandi: "சந்தை",
    quintal: "ஒரு குவிண்டாலுக்கு",
    min: "குறைந்தபட்சம்",
    max: "அதிகபட்சம்",
    modal: "அதிகம் விற்ற விலை",
    approxKg: "ஒரு கிலோவுக்கு சுமார்",
    source: "தகவல்",
  },
  kn: {
    crops: ["ಈರುಳ್ಳಿ", "ಬದನೆಕಾಯಿ", "ಟೊಮೇಟೊ", "ಆಲೂಗಡ್ಡೆ"],
    gap: "ಸ್ಥಳೀಯ ಬೆಲೆಯನ್ನು ಖಚಿತಪಡಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.",
    mandi: "ಮಾರುಕಟ್ಟೆ",
    quintal: "ಪ್ರತಿ ಕ್ವಿಂಟಲ್‌ಗೆ",
    min: "ಕನಿಷ್ಠ",
    max: "ಗರಿಷ್ಠ",
    modal: "ಹೆಚ್ಚಾಗಿ ಮಾರಾಟವಾದ ಬೆಲೆ",
    approxKg: "ಪ್ರತಿ ಕಿಲೋಗೆ ಸುಮಾರು",
    source: "ಮೂಲ",
  },
  ml: {
    crops: ["സവാള", "വഴുതന", "തക്കാളി", "ഉരുളക്കിഴങ്ങ്"],
    gap: "പ്രാദേശിക വില സ്ഥിരീകരിക്കാനായില്ല.",
    mandi: "ചന്ത",
    quintal: "ഒരു ക്വിന്റലിന്",
    min: "കുറഞ്ഞ വില",
    max: "കൂടിയ വില",
    modal: "ഏറ്റവും കൂടുതൽ വിറ്റ വില",
    approxKg: "ഒരു കിലോയ്ക്ക് ഏകദേശം",
    source: "വിവരം",
  },
  mr: {
    crops: ["कांदा", "वांगी", "टोमॅटो", "बटाटा"],
    gap: "स्थानिक भावाची खात्री करता आली नाही.",
    mandi: "मंडई",
    quintal: "प्रति क्विंटल",
    min: "किमान",
    max: "कमाल",
    modal: "सर्वसाधारण भाव",
    approxKg: "प्रति किलो सुमारे",
    source: "स्रोत",
  },
  gu: {
    crops: ["ડુંગળી", "રીંગણ", "ટામેટાં", "બટાકા"],
    gap: "સ્થાનિક ભાવની ખાતરી થઈ શકી નથી.",
    mandi: "મંડી",
    quintal: "પ્રતિ ક્વિન્ટલ",
    min: "લઘુત્તમ",
    max: "મહત્તમ",
    modal: "સૌથી સામાન્ય ભાવ",
    approxKg: "પ્રતિ કિલો આશરે",
    source: "સ્રોત",
  },
  bn: {
    crops: ["পেঁয়াজ", "বেগুন", "টমেটো", "আলু"],
    gap: "স্থানীয় দাম নিশ্চিত করা যায়নি।",
    mandi: "বাজার",
    quintal: "প্রতি কুইন্টালে",
    min: "সর্বনিম্ন",
    max: "সর্বোচ্চ",
    modal: "সবচেয়ে বেশি যে দামে বিক্রি হয়েছে",
    approxKg: "প্রতি কিলোতে প্রায়",
    source: "সূত্র",
  },
  pa: {
    crops: ["ਪਿਆਜ਼", "ਬੈਂਗਣ", "ਟਮਾਟਰ", "ਆਲੂ"],
    gap: "ਸਥਾਨਕ ਭਾਅ ਦੀ ਪੁਸ਼ਟੀ ਨਹੀਂ ਹੋ ਸਕੀ।",
    mandi: "ਮੰਡੀ",
    quintal: "ਪ੍ਰਤੀ ਕੁਇੰਟਲ",
    min: "ਘੱਟੋ ਘੱਟ",
    max: "ਵੱਧ ਤੋਂ ਵੱਧ",
    modal: "ਸਭ ਤੋਂ ਆਮ ਭਾਅ",
    approxKg: "ਪ੍ਰਤੀ ਕਿਲੋ ਲਗਭਗ",
    source: "ਸਰੋਤ",
  },
  od: {
    crops: ["ପିଆଜ", "ବାଇଗଣ", "ଟମାଟୋ", "ଆଳୁ"],
    gap: "ସ୍ଥାନୀୟ ଦର ନିଶ୍ଚିତ କରିପାରିଲି ନାହିଁ।",
    mandi: "ମଣ୍ଡି",
    quintal: "କ୍ୱିଣ୍ଟାଲ ପିଛା",
    min: "ସର୍ବନିମ୍ନ",
    max: "ସର୍ବାଧିକ",
    modal: "ସବୁଠାରୁ ଅଧିକ ବିକ୍ରି ହୋଇଥିବା ଦର",
    approxKg: "କିଲୋ ପିଛା ପ୍ରାୟ",
    source: "ସୂତ୍ର",
  },
};

interface QuotedMarket {
  answer: string;
  url: string;
  site: string;
  quotes: string[];
  assumed?: string;
}

/** Read one checked row directly. Ambiguous markets, mixed dates, extra
 * amounts and unfamiliar formats stay on the ordinary translation path. */
export function marketPriceWords(result: QuotedMarket, lang: string): string | null {
  const { answer, url, site, quotes } = result;
  const voice = voices[lang];
  const path = /^https:\/\/(?:www\.)?mandibhavindia\.in\/en\/mandi\/[a-z-]+\/[a-z-]+(?:\/([a-z-]+))?\/?$/i.exec(url);
  if (!voice || !path || site !== "Mandi Bhav India" || !/\bquintal\b/i.test(answer)) return null;
  // Call announces this assumption separately. Keep the price columns tied
  // to the verified row even when the caller's town spelling was corrected.
  if (result.assumed && !answer.startsWith("This is for " + result.assumed + ". ")) return null;
  const rows = quotes.map(mandiRow).filter((row) => !!row);
  const row = rows[0];
  const names = markets(answer);
  const market = names[0]?.[1];
  if (rows.length !== 1 || !row || names.length !== 1 || !market) return null;
  const dates = [...answer.matchAll(/\b\d{1,2} [A-Za-z]{3,9} 20\d\d\b/g)];
  if (dates.length !== 1 || stateDate(dates[0]![0]) !== row.date) return null;
  const facts = columns(answer);
  if (
    facts.modal !== row.modal ||
    (facts.min !== undefined && facts.min !== row.min) ||
    (facts.max !== undefined && facts.max !== row.max) ||
    (facts.min === undefined) !== (facts.max === undefined)
  )
    return null;
  if (
    facts.kilo !== undefined &&
    ![Math.round(row.modal / 100), Math.round(row.modal / 10000) * 100].includes(facts.kilo)
  )
    return null;
  const amounts = [...answer.matchAll(new RegExp(money, "giu"))];
  if (amounts.length !== Object.values(facts).filter((x) => x !== undefined).length) return null;
  const [item, ...rest] = row.itemAndGrade.split(" ");
  const cropIndex = ["onion", "brinjal", "tomato", "potato"].indexOf(label(item!));
  const crop = voice.crops[cropIndex];
  if (!crop || !label(answer).split(" ").includes(label(item!))) return null;
  let grade = rest.join(" ");
  let place = market;
  if (path[1]) {
    if (label(path[1]) !== label(market)) return null;
  } else {
    // District pages put the selling market between the crop and its grade.
    if (!grade.startsWith(market)) return null;
    grade = grade.slice(market.length);
    const qualifier = /^(?:\s*\([^()]{1,35}\)| Market)(?= |$)/.exec(grade)?.[0];
    if (qualifier) {
      if (!label(answer).includes(label(qualifier))) return null;
      place += " " + qualifier.trim().replace(/ +\)/g, ")");
      grade = grade.slice(qualifier.length);
    }
    if (!grade.startsWith(" ")) return null;
  }
  const gradeWords = grade.trim().split(" · ");
  if (gradeWords.length > 1 && label(gradeWords[0]!) === label(item!)) gradeWords.shift();
  grade = gradeWords.join(", ");
  if (!/^[a-zA-Z][a-zA-Z ,.-]{0,36}$/.test(grade)) return null;
  const day = new Date(row.date).toLocaleDateString(lang === "od" ? "or-IN" : lang + "-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const gap = /\bhas no current\b|\bcould(?:n't| not) verify a local price\b/i.test(answer) ? voice.gap + " " : "";
  const limits =
    facts.min !== undefined ? voice.min + " " + rupees(row.min) + ", " + voice.max + " " + rupees(row.max) + ", " : "";
  const kg = facts.kilo !== undefined ? " " + voice.approxKg + " " + rupees(facts.kilo) + "." : "";
  return `${gap}${day}, ${place} ${voice.mandi}. ${crop}, ${grade}, ${voice.quintal}, ${limits}${voice.modal} ${rupees(row.modal)}.${kg} ${voice.source}, ${site}.`;
}
