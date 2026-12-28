import { shareIn } from "./turn-taking.ts";

/**
 * On the phone another model reads our words aloud, and it turns digits into words by itself. Once it said
 * 59,999 for a price of 69,999. So every number is written in words here, by plain code, before it gets there.
 */
type Tongue = "te" | "hi" | "en";

const HI = (
  "शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस " +
  "तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ " +
  "साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी " +
  "नब्बे इक्यानवे बानवे तिरानवे चौरानवे पंचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे"
).split(" ");
const TE =
  "సున్నా ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది తొమ్మిది పది పదకొండు పన్నెండు పదమూడు పద్నాలుగు పదిహేను పదహారు పదిహేడు పద్దెనిమిది పందొమ్మిది".split(
    " ",
  );
const TE_TENS = "- - ఇరవై ముప్పై నలభై యాభై అరవై డెబ్బై ఎనభై తొంభై".split(" ");
const EN =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const EN_TENS = "- - twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

function below100(n: number, tongue: Tongue): string {
  if (tongue === "hi") return HI[n]!;
  const [small, tens, join] = tongue === "te" ? ([TE, TE_TENS, " "] as const) : ([EN, EN_TENS, "-"] as const);
  return n < 20 ? small[n]! : tens[Math.floor(n / 10)]! + (n % 10 ? join + small[n % 10] : "");
}

/** `before` is true when a word such as rupees follows. Telugu then says "ఆరు వేల" and not "ఆరు వేలు". */
export function inNumberWords(value: number, tongue: Tongue, before = false): string {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError("Only whole numbers from zero");
  const parts: string[] = [];
  let rest = value;
  const SCALES: [size: number, hi: string, en: string, one: string, many: string, joined: string][] = [
    [10_000_000, "करोड़", "crore", "ఒక కోటి", "కోట్లు", "కోట్ల"],
    [100_000, "लाख", "lakh", "ఒక లక్ష", "లక్షలు", "లక్షల"],
    [1000, "हज़ार", "thousand", "వెయ్యి", "వేలు", "వేల"],
    [100, "सौ", "hundred", "వంద", "వందలు", "వందల"],
  ];
  for (const [size, hi, en, one, many, joined] of SCALES) {
    const count = Math.floor(rest / size);
    if (!count) continue;
    rest %= size;
    if (tongue !== "te")
      parts.push(
        `${count >= 100 ? inNumberWords(count, tongue) : below100(count, tongue)} ${tongue === "hi" ? hi : en}`,
      );
    else if (count === 1) parts.push(size === 100 && rest ? "నూట" : one);
    else
      parts.push(
        `${count >= 100 ? inNumberWords(count, tongue, true) : below100(count, tongue)} ${rest || before ? joined : many}`,
      );
  }
  if (rest || !parts.length) parts.push(below100(rest, tongue));
  return parts.join(" ");
}

const digitByDigit = (digits: string, tongue: Tongue) =>
  [...digits].map((digit) => below100(Number(digit), tongue)).join(" ");

function year(value: number, tongue: Tongue): string {
  const [first, last] = [Math.floor(value / 100), value % 100];
  if (value >= 2000 && tongue !== "en") return inNumberWords(value, tongue);
  if (value >= 2000 && value < 2010) return inNumberWords(value, tongue);
  if (tongue === "en")
    return `${below100(first, "en")} ${last ? (last < 10 ? `oh ${EN[last]}` : below100(last, "en")) : "hundred"}`;
  return tongue === "hi"
    ? `${HI[first]} सौ${last ? ` ${HI[last]}` : ""}`
    : `${below100(first, "te")} వందల${last ? ` ${below100(last, "te")}` : ""}`;
}

/** Some Hindi letters can be written in two ways, so patterns and text are brought to the same one. */
const re = (source: string, flags = "iu") => new RegExp(source.normalize("NFC"), flags);
const MORNING = "ఉదయం|ఉదయాన|పొద్దున|తెల్లవారు|सुबह|सवेरे|\\bmorning\\b",
  NOON = "మధ్యాహ్నం|दोपहर|\\bafternoon\\b|\\bnoon\\b",
  EVENING = "సాయంత్రం|शाम|\\bevening\\b",
  NIGHT = "రాత్రి|रात|\\bnight\\b|\\bmidnight\\b";
/** Words that already say this part of the day. Another one before it belongs to another time. */
const SAID: RegExp[] = [
  `${MORNING}|${NIGHT}`,
  `${MORNING}|${NIGHT}`,
  MORNING,
  `${NOON}|${EVENING}`,
  `${EVENING}|${NOON}`,
  `${NIGHT}|${EVENING}`,
].map((words) => re(words));
const JUST_SAID = re(`(?:${MORNING}|${NOON}|${EVENING}|${NIGHT})[\\s,]*$`);
const partIndex = (hour: number) => (hour < 4 ? 0 : hour < 6 ? 1 : hour < 12 ? 2 : hour < 16 ? 3 : hour < 19 ? 4 : 5);
const PARTS: Record<Tongue, string[]> = {
  te: ["రాత్రి", "ఉదయం", "ఉదయం", "మధ్యాహ్నం", "సాయంత్రం", "రాత్రి"],
  hi: ["रात", "सुबह", "सुबह", "दोपहर", "शाम", "रात"],
  en: ["at night", "in the morning", "in the morning", "in the afternoon", "in the evening", "at night"],
};
const WORD_END = "(?![\\p{L}\\p{M}])";
// A transcript can already include the minute unit, as in "11:02 నిమిషాలకు".
// Extract and consume the same suffix so only its grammatical ending survives.
const TELUGU_AT = `(?:గంటల|నిమిషాల)?(కు|కి)${WORD_END}`;
const TELUGU_PERIOD = re(`^\\s*([ap])\\.?m\\b(?:\\.(?=\\s*${TELUGU_AT}))?`);

function timeWords(hour: number, minute: number, said: boolean, after: string, tongue: Tongue): string {
  const h = below100(hour % 12 || 12, tongue);
  const m = below100(minute, tongue);
  const part = PARTS[tongue][partIndex(hour)]!;
  if (tongue === "en")
    return `${h}${minute ? ` ${minute < 10 ? "oh " : ""}${m}` : said ? "" : " o'clock"}${said ? "" : ` ${part}`}`;
  const start = said ? "" : `${part} `;
  if (tongue === "hi") return `${start}${h} ${minute ? `बजकर ${m} मिनट${/^\s*बजे/u.test(after) ? " पर" : ""}` : "बजे"}`;
  // "5:30 కి" and "5:30 గంటలకు" both become "ఐదు గంటల ముప్పై నిమిషాలకు".
  const ending = AFTER_TIME.te.exec(after)?.[1];
  const unit = (joined: string, many: string) =>
    ending ? `${joined}${ending}` : /^\s*(?:నిమిషాల\s+)?(?:నుంచి|నుండి|వరకు|తర్వాత|లోపు|లోగా)/u.test(after) ? joined : many;
  return `${start}${h} ${minute ? `గంటల ${m} ${unit("నిమిషాల", "నిమిషాలు")}` : unit("గంటల", "గంటలు")}`;
}
const AFTER_TIME: Record<Tongue, RegExp> = {
  te: re(`^\\s*(?:${TELUGU_AT}|(?:గంటలు|నిమిషాలు|నిమిషాల)${WORD_END})`),
  hi: re(`^\\s*बजे${WORD_END}`),
  en: /^\s*(?:o'clock|hours)\b/i,
};

/** How long something takes is no time of the day. */
const LASTS = re(
  "(?:\\b(?:takes?|journey|duration|delay|delayed|late|lasts?)\\b|ప్రయాణ|ఆలస్యం|పడుతుంది|सफर|सफ़र|देरी|देर|यात्रा)[^\\d.]{0,16}$",
);
const CLOCK_AFTER = re(`^\\s*(?:${TELUGU_AT}|बजे|पर${WORD_END}|[ap]\\.?m\\b)`);
const HOURS_AFTER = re(`^\\s?(?:hrs?\\b|hours?\\b|घंटे|घंटा|घण्टे|గంటలు${WORD_END}|గంటల${WORD_END})`);
function durationWords(hours: number, minutes: number, tongue: Tongue): string {
  const h = hours
    ? `${inNumberWords(hours, tongue, true)} ${tongue === "te" ? (hours === 1 ? "గంట" : minutes ? "గంటల" : "గంటలు") : tongue === "hi" ? (hours === 1 ? "घंटा" : "घंटे") : hours === 1 ? "hour" : "hours"}`
    : "";
  const m =
    minutes || !hours
      ? `${below100(minutes, tongue)} ${tongue === "te" ? "నిమిషాలు" : tongue === "hi" ? "मिनट" : minutes === 1 ? "minute" : "minutes"}`
      : "";
  return [h, m]
    .filter(Boolean)
    .join(" ")
    .replace(/^ఒకటి గంట/u, "ఒక గంట");
}

const MONTHS: Record<Tongue, string[]> = {
  en: "January February March April May June July August September October November December".split(" "),
  hi: "जनवरी फरवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर".split(" "),
  te: "జనవరి ఫిబ్రవరి మార్చి ఏప్రిల్ మే జూన్ జూలై ఆగస్టు సెప్టెంబర్ అక్టోబర్ నవంబర్ డిసెంబర్".split(" "),
};
const EN_ORDINAL: Record<string, string> = {
  one: "first",
  two: "second",
  three: "third",
  five: "fifth",
  eight: "eighth",
  nine: "ninth",
  twelve: "twelfth",
};
const ordinal = (words: string) =>
  words.replace(
    /[a-z]+$/,
    (last) => EN_ORDINAL[last] ?? (last.endsWith("y") ? `${last.slice(0, -1)}ieth` : `${last}th`),
  );

/** What is counted. Such a number is never a code or a year. */
const COUNTED = re(
  "^\\s*(?:రూపాయ|రూ[\\s.]|కిలో|క్వింటా|లీటర్|గ్రాము|మంది|పాయింట్|రోజు|కోట్|లక్ష|వేల|रुपय|रुपए|रुपये|रु[\\s.]|रू|किलो|क्विंटल|लीटर|ग्राम|किमी|लोग|अंक|दिन|करोड़|लाख|हज़ार|हजार|rupees?|rs\\b|kg|kilos?|quintals?|lit|grams?|km|people|points?|days?|crores?|lakhs?|thousand|million|billion)",
);
const CURRENCY_BEFORE = re("(?:\\brs\\.?|\\binr|రూ\\.?|रु\\.?|रू\\.?)\\s?$");
const CODE_BEFORE = re(
  "(?:నంబర్|నెంబర్|కోడ్|హెల్ప్[\\s\\u200c]?లైన్|పిన్|ఫోన్|ट्रेन|नंबर|नम्बर|कोड|हेल्प\\s?लाइन|पिन|फोन|फ़ोन|\\b(?:number|no|code|pin|helpline|phone|dial))(?:\\s(?:is|on|है|हैं))?[\\s:.,]{0,3}$",
);
const NO_NOUN = re(`^\\s*(?:నుంచి|నుండి|వరకు|కి|కు|న|లో|లేదా|మరియు|కంటే|అని|${MONTHS.te.join("|")})${WORD_END}`);
const SCALE =
  "(?:\\s?(?:thousand|lakhs?|crores?|cr|million|billion|हज़ार|हजार|लाख|करोड़|अरब|వేలు|వేల|లక్షలు|లక్షల|లక్ష|కోట్లు|కోట్ల|కోటి)(?![\\p{L}\\p{M}]))*";
/** The comma has to be inside the number. "₹2,000, and" and "25,26,27 December" are not one long number. */
const AMOUNT = "(?:\\d{1,3}(?:,\\d{2,3})*,\\d{3}(?!\\d)|\\d+)(?:\\.\\d+)?";
const TOKENS = [
  "(?<phone>(?:1800|1860)(?:[\\s-]\\d{2,7}){1,3}|0\\d{2,4}[\\s-]\\d{6,8}|\\+91[\\s-]?\\d{5}[\\s-]?\\d{5})(?![\\d,])",
  "(?<iso>20\\d{2}-[01]\\d-[0-3]\\d)(?![\\d-])",
  "(?<dmy>[0-3]?\\d[/.-][01]?\\d[/.-]20\\d{2})(?![\\d/-])",
  `₹\\s?(?<r1>${AMOUNT})(?<s1>${SCALE})(?:(?:\\s?[-–—]\\s?₹?\\s?|\\s?(?:to|से|నుంచి)\\s?₹\\s?)(?<r2>${AMOUNT})(?<s2>${SCALE}))?`,
  `(?<h>\\d{1,3}):(?<m>[0-5]\\d)(?!\\d)`,
  `(?<h3>[01]?\\d|2[0-3])\\.(?<m3>[0-5]\\d)(?=\\s?(?:${TELUGU_AT}|बजे${WORD_END}))`,
  `(?<low>${AMOUNT})\\s?[-–—]\\s?(?<high>${AMOUNT})(?![\\d-])`,
  `(?<n>${AMOUNT})`,
].join("|");
// "Rs.69,999" is a price, but the 3 in "1.2.3" is no number of its own.
const FIND = re(`(?<![\\p{L}\\p{M}\\d]|\\d\\.)(?<minus>[-−](?=\\d))?(?:${TOKENS})`, "giu");

/** The language the words are written in, because a caller can change it in the middle of a call. */
function tongueOf(text: string, language: string): Tongue | null {
  const count = (script: RegExp) => text.match(script)?.length ?? 0;
  // A brand can fill half of a Telugu sentence with English letters, but no English sentence has Telugu ones.
  if (count(/\p{Script=Telugu}/gu) >= 4) return "te";
  if (count(/\p{Script=Devanagari}/gu) >= 4) return language === "mr" ? null : "hi";
  if (!count(/\p{L}/gu)) return language === "te" || language === "hi" || language === "en" ? language : null;
  return shareIn(text, "en") >= 0.7 ? "en" : null;
}

/** An amount in words. `follows` is what stands after it. */
function amountWords(raw: string, follows: string, tongue: Tongue): string {
  const [whole, decimals] = raw.replaceAll(",", "").split(".") as [string, string?];
  const value = Number(whole);
  if (!Number.isSafeInteger(value) || value >= 1_000_000_000_000) return digitByDigit(whole, tongue);
  const noun = /^\s*[\p{L}\p{M}]/u.test(follows);
  let words = inNumberWords(value, tongue, noun && decimals === undefined);
  // "ఒక రూపాయి" and "ఇరవై ఒక్క డిగ్రీలు", but "ఒకటి డిసెంబర్" and "ఇరవై ఒకటి నుంచి".
  if (tongue === "te" && noun && decimals === undefined && !NO_NOUN.test(follows))
    words = value === 1 ? "ఒక" : words.replace(/ ఒకటి$/u, " ఒక్క");
  return decimals === undefined
    ? words
    : `${words} ${tongue === "te" ? "పాయింట్" : tongue === "hi" ? "दशमलव" : "point"} ${digitByDigit(decimals, tongue)}`;
}

/** In the languages whose other number words nobody has checked yet. `stem` is in every form of the word rupee. */
const GROUPS: Record<string, { units: [thousand: string, lakh: string, crore: string]; rupees: string; stem: string }> =
  {
    ta: { units: ["ஆயிரம்", "லட்சம்", "கோடி"], rupees: "ரூபாய்", stem: "ரூபா" },
    kn: { units: ["ಸಾವಿರ", "ಲಕ್ಷ", "ಕೋಟಿ"], rupees: "ರೂಪಾಯಿ", stem: "ರೂಪಾಯ" },
    ml: { units: ["ആയിരം", "ലക്ഷം", "കോടി"], rupees: "രൂപ", stem: "രൂപ" },
    mr: { units: ["हजार", "लाख", "कोटी"], rupees: "रुपये", stem: "रुप" },
    gu: { units: ["હજાર", "લાખ", "કરોડ"], rupees: "રૂપિયા", stem: "રૂપિ" },
    bn: { units: ["হাজার", "লাখ", "কোটি"], rupees: "টাকা", stem: "টাকা" },
    pa: { units: ["ਹਜ਼ਾਰ", "ਲੱਖ", "ਕਰੋੜ"], rupees: "ਰੁਪਏ", stem: "ਰੁਪ" },
    od: { units: ["ହଜାର", "ଲକ୍ଷ", "କୋଟି"], rupees: "ଟଙ୍କା", stem: "ଟଙ୍କା" },
  };
/** 1,25,750 and not "27,28" or "112,108", which are two numbers. */
const INDIAN = /^\d{1,2}(?:,\d{2})*,\d{3}(?:\.\d+)?$/;

/**
 * 69,999 becomes "69 thousand 999", so the voice never has more than three digits to count.
 * Dates, times, train numbers, PIN codes and phone numbers stay as they are.
 */
function inGroups(text: string, language: string): string {
  const group = GROUPS[language];
  if (!group) return text;
  const { units, rupees, stem } = group;
  const [thousand, lakh, crore] = units;
  const amountOf = (number = "") => Number(number.replaceAll(",", ""));
  const grouped = (number: string): string => {
    const [whole = "", part] = number.replaceAll(",", "").split(".");
    const value = Number(whole);
    const parts: [number, string][] = [
      [Math.floor(value / 1e7), crore],
      [Math.floor(value / 1e5) % 100, lakh],
      [Math.floor(value / 1000) % 100, thousand],
    ];
    const said = parts.flatMap(([count, word]) => (count ? [`${count} ${word}`] : []));
    if (value % 1000 || part || !said.length) said.push(`${value % 1000}${part ? `.${part}` : ""}`);
    return said.join(" ");
  };
  // One amount, or a range such as ₹2,300-2,500, and perhaps "crore" after it.
  const scale = [...units, "இலட்சம்", "লক্ষ"].join("|");
  const amounts = new RegExp(
    `(?<!\\d|\\d[,.:])(₹\\s?)?(${AMOUNT})(?:(\\s?[-–]\\s?)₹?\\s?(${AMOUNT}))?(\\s?(?:${scale})(?![\\p{L}\\p{M}]))?`,
    "gu",
  );
  const plain = text.replace(/(?![0-9])\p{Nd}/gu, (digit) => String((digit.codePointAt(0)! - 6) & 15));
  const spoken = plain.replace(
    amounts,
    (all: string, sign = "", from: string, dash = "", to = "", unit = "", at: number, whole: string) => {
      const named = whole
        .slice(at + all.length)
        .trimStart()
        .startsWith(stem);
      const long = (number: string) =>
        (sign !== "" || INDIAN.test(number) || (named && /^\d{4,}/.test(number))) && amountOf(number) >= 1000;
      if (!long(from) && !long(to)) return all;
      const money = sign && !named ? ` ${rupees}` : "";
      // "₹2,300 - 25 December" is one price and a date.
      if (to && amountOf(to) < amountOf(from)) return grouped(from) + money + dash + to + unit;
      return grouped(from) + (to ? dash + grouped(to) : "") + unit + money;
    },
  );
  if (spoken === plain) return text;
  // An ending such as -ला belongs to another form of the Marathi word.
  return language === "mr"
    ? spoken.replace(/रुपये(?=[\p{L}])/gu, "रुपयां").replace(/रुपयांला(?![\p{L}\p{M}])/gu, "रुपयांना")
    : spoken;
}

/** The same text with every number written as people say it. Languages whose number words we cannot check stay as they are. */
export function numbersAloud(text: string, language: string): string {
  const tongue = tongueOf(text, language);
  if (!tongue) return inGroups(text, language);
  if (!/\p{Nd}/u.test(text)) return text;
  // ౧౨ and १२ are 12.
  const plain = text.normalize("NFC").replace(/(?![0-9])\p{Nd}/gu, (digit) => String((digit.codePointAt(0)! - 6) & 15));
  const to = tongue === "te" ? "నుంచి" : tongue === "hi" ? "से" : "to";
  // "23:55" or "05:30" anywhere shows that the hours go up to 24, so 11:30 is in the morning.
  const day24 = /(?<!\d)(?:0\d|1[3-9]|2[0-3]):[0-5]\d(?!\s?[ap]\.?m)/i.test(plain);
  let out = "";
  let from = 0;
  for (const match of plain.matchAll(FIND)) {
    const g = match.groups!;
    const start = match.index;
    let end = start + match[0].length;
    if (start < from) continue;
    const before = plain.slice(0, start),
      after = plain.slice(end);
    let words: string;
    if (g.phone)
      words = g.phone
        .split(/[\s-]+/)
        .map((part) => digitByDigit(part.replace(/\D/g, ""), tongue))
        .join(", ");
    else if (g.iso || g.dmy) {
      const parts = (g.iso ?? g.dmy)!.split(/[/.-]/).map(Number);
      const [y, mo, d] = g.iso ? parts : parts.toReversed();
      const month = MONTHS[tongue][mo! - 1];
      if (!month || !d || d > 31) continue;
      words = `${below100(d, tongue)} ${month} ${year(y!, tongue)}`;
    } else if (g.r1) {
      const ending = tongue === "te" && re("^\\s?(?:కి|కు|కే|లో|లోపు|కంటే|వరకు|నుంచి|నుండి|చొప్పున|మధ్య|దాకా)").test(after);
      const rupees = tongue === "te" ? (ending ? "రూపాయల" : "రూపాయలు") : tongue === "hi" ? "रुपये" : "rupees";
      words = `${amountWords(g.r1, g.s1 || " x", tongue)}${g.s1}${g.r2 ? ` ${to} ${amountWords(g.r2, g.s2 || " x", tongue)}${g.s2}` : ""} ${rupees}`;
    } else if (g.h || g.h3) {
      const hour = Number(g.h ?? g.h3),
        minute = Number(g.m ?? g.m3);
      const unit = HOURS_AFTER.exec(after)?.[0];
      const clock = CLOCK_AFTER.test(after);
      if (!clock && (LASTS.test(before) || (unit && !/hours/i.test(unit)) || hour > 23)) {
        words = durationWords(hour, minute, tongue);
        end += unit?.length ?? 0;
      } else {
        // "शाम 5:30" and "9:30" count to 12, whatever the other times do.
        const known = hour > 12 || (g.h ?? g.h3)!.startsWith("0") || (day24 && hour >= 10);
        const near = SAID[partIndex(hour)]!;
        const said =
          !known ||
          near.test(plain.slice(Math.max(from, start - 28), start)) ||
          near.test(after.slice(0, 16)) ||
          (hour <= 12 && (JUST_SAID.test(before) || /^\s?[ap]\.?m\b/i.test(after)));
        const period = tongue === "te" && hour >= 1 && hour <= 12 ? TELUGU_PERIOD.exec(after) : null;
        const clockHour = period ? (hour % 12) + (period[1]!.toLowerCase() === "p" ? 12 : 0) : hour;
        const suffix = after.slice(period?.[0].length ?? 0);
        words = timeWords(clockHour, minute, period ? JUST_SAID.test(before) : said, suffix, tongue);
        end += (period?.[0].length ?? 0) + (AFTER_TIME[tongue].exec(suffix)?.[0].length ?? 0);
      }
    } else if (g.low && g.high) {
      if (/^0\d/.test(g.low) || (g.low + g.high).replace(/\D/g, "").length > 14)
        words = `${digitByDigit(g.low.replace(/\D/g, ""), tongue)}, ${digitByDigit(g.high.replace(/\D/g, ""), tongue)}`;
      else words = `${amountWords(g.low, ` ${to}`, tongue)} ${to} ${amountWords(g.high, after, tongue)}`;
    } else {
      const raw = g.n!;
      const digits = raw.replaceAll(",", ""),
        comma = raw.includes(","),
        decimal = raw.includes(".");
      const paid = CURRENCY_BEFORE.test(before);
      const counted = comma || decimal || paid || COUNTED.test(after);
      const attached = /^[\p{L}\p{M}]+/u.exec(after)?.[0];
      let glue = "";
      if (attached && !counted) {
        // "17T", "5G" and "17टी" are names, which the voice reads better as they are.
        if (/^[A-Za-z]/.test(attached)) {
          if (tongue !== "en" || !/^(?:st|nd|rd|th)$/i.test(attached)) continue;
          out += plain.slice(from, start) + ordinal(inNumberWords(Number(digits), "en"));
          from = end + attached.length;
          continue;
        }
        if (digits.length < 4 && !re("^(?:కి|కు|న|లో|లోపు|లకు|ల|వ|వేల|గా|కే|మంది|वाँ|वां|वीं|वें|में|से|को|का|की|के)$").test(attached))
          continue;
      } else if (attached && COUNTED.test(after)) glue = " ";
      if (attached && tongue === "hi" && !/^व/u.test(attached)) glue = " ";
      // The 4 of "Nord Buds 4" belongs to the name.
      if (tongue !== "en" && !counted && digits.length <= 3 && /[A-Za-z][A-Za-z0-9+]*\s$/.test(before)) continue;
      if (
        !counted &&
        (digits.length >= 5 ||
          (digits.startsWith("0") && digits.length > 1) ||
          digits === "112" ||
          (digits.length >= 3 && CODE_BEFORE.test(before)))
      )
        words = digitByDigit(digits, tongue);
      else if (!counted && digits.length === 4 && Number(digits) >= 1800 && Number(digits) < 2100)
        words = year(Number(digits), tongue);
      else words = amountWords(raw, attached && !glue ? " కి" : after, tongue);
      if (attached === "వ") words = words.replace(/[ుి]$/u, "");
      words += glue;
      const percent = /^\s?%/.exec(after)?.[0];
      if (percent) {
        words += ` ${tongue === "te" ? "శాతం" : tongue === "hi" ? "प्रतिशत" : "percent"}`;
        end += percent.length;
      }
    }
    if (g.minus)
      words =
        /(?:^|[\s(])$/.test(before) && !g.phone
          ? `${tongue === "te" ? "మైనస్" : tongue === "hi" ? "माइनस" : "minus"} ${words}`
          : `-${words}`;
    out += plain.slice(from, start) + words;
    from = end;
  }
  return out + plain.slice(from);
}
