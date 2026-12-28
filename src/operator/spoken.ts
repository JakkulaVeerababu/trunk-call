import type { Language } from "../config.ts";
import { yesNo } from "../sarvam/prism.ts";
import { shareIn, tokens } from "../turn-taking.ts";
import { SHORT_MONTHS } from "../when.ts";
import type { Judge } from "./gate.ts";
import { distance, englishLetters } from "./letters.ts";
import { numbersOff } from "./numbers.ts";
import { sound } from "./sound.ts";

/** Small English words written in the letters of Telugu or Hindi. One can be a loan word, but three make an English sentence. */
const ENGLISH_IN = {
  te: new Set(
    "ద అండ్ ఆఫ్ ఈజ్ ఆర్ వాజ్ వర్ హ్యాస్ హ్యావ్ హ్యాడ్ విల్ సేస్ సెడ్ బిఫోర్ ఆఫ్టర్ బీన్ ఫ్రమ్ విత్ ఫర్ దట్ దిస్ ఆన్ ఇన్ టు ఇట్ హిస్ హర్ దేర్ బై ఆల్సో విచ్ ది అవర్ యువర్ యూ హావ్ సో మచ్ డిడంట్ డోంట్ నాట్ బట్ దే వి అబౌట్ గెట్ నౌ".split(
      " ",
    ),
  ),
  hi: new Set(
    "द एंड ऑफ इज आर वाज वर हैज हैव हैड विल सेज सेड बिफोर आफ्टर बीन फ्रॉम विद फॉर दैट दिस ऑन इट हिज हर देयर बाय ऑल्सो विच अवर योर यू हैव सो मच डिडंट डोंट नॉट बट दे वी अबाउट गेट नाउ".split(
      " ",
    ),
  ),
};

/** The model sometimes reads an English page aloud as it stands. The caller asked in their own language. */
export function otherTongue(spoken: string, language: Language): string | null {
  // A brand name can fill half of a Telugu line with English letters.
  if (language.id === "en")
    return shareIn(spoken, "en") < 0.5 || (spoken.match(/[\u0900-\u0963\u0966-\u0d7f]/gu)?.length ?? 0) >= 4
      ? "That was not English. Say it in simple English."
      : null;
  // One word in the letters of another Indian language is read out as nonsense, or not at all.
  const letters = spoken.match(/[\u0900-\u0963\u0966-\u0d7f]/gu) ?? [];
  const foreign = letters.filter((letter) => shareIn(letter, language.id) === 0 && /\p{L}/u.test(letter));
  if (foreign.length)
    return `A word was written in the letters of another language: ${foreign.slice(0, 3).join(" ")}. Write every word in the script of ${language.english}.`;
  // "చittoర్" cannot be read aloud. English with an ending, as in PINకి, can.
  if (/[\u0900-\u0d7f][a-z]/iu.test(spoken))
    return `A word was written half in ${language.english} and half in English letters. Write the whole word in the script of ${language.english}.`;
  const small =
    language.id === "te" || language.id === "hi"
      ? new Set(tokens(spoken).filter((word) => ENGLISH_IN[language.id as "te" | "hi"].has(word))).size
      : 0;
  return shareIn(spoken, language.id) < 0.35 || small >= 3
    ? `That was English and not ${language.english}. Say it in simple everyday ${language.english}, in its own script.`
    : null;
}

/** Maund, about 37 to 40 kg, is easily mixed up with quintal, which is 100 kg. Whole words only. */
const MAUND = /(?<![\p{L}\p{M}])(মণ|মন|मण|મણ|ਮਣ|ମହଣ|మణుగు|మణుగుకు|maunds?)(?![\p{L}\p{M}])/iu;

const MONTH =
  "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DAY_MONTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b(?:,?\\s+(20\\d{2})\\b)?`, "gi");
const MONTH_DAY = new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,?\\s+(20\\d{2})\\b)?`, "gi");
const monthNumber = (name: string) => SHORT_MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

const DAY_MS = 86_400_000;

/** How many days ago each date in the text was. Dates still to come are negative. */
function agesIn(text: string, now: Date): number[] {
  const [today, thisMonth, thisYear] = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "numeric",
    year: "numeric",
  })
    .format(now)
    .split("/")
    .map(Number) as [number, number, number];
  const found: [day: number, month: number, year?: number][] = [];
  const full = (year?: string) => (year ? Number(year) + (year.length === 2 ? 2000 : 0) : undefined);
  for (const m of text.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-]((?:20)?\d{2})\b/g))
    found.push([Number(m[1]), Number(m[2]), full(m[3])]);
  for (const m of text.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)) found.push([Number(m[3]), Number(m[2]), full(m[1])]);
  for (const m of text.matchAll(DAY_MONTH)) found.push([Number(m[1]), monthNumber(m[2]!), full(m[3])]);
  for (const m of text.matchAll(MONTH_DAY)) found.push([Number(m[2]), monthNumber(m[1]!), full(m[3])]);
  const at = Date.UTC(thisYear, thisMonth - 1, today);
  return found
    .filter(([d, m]) => m >= 1 && m <= 12 && d >= 1 && d <= 31)
    .map(([d, m, year]) => {
      if (year) return (at - Date.UTC(year, m - 1, d)) / DAY_MS;
      // Around New Year, 2 January is next week and not last winter.
      const days = (at - Date.UTC(thisYear, m - 1, d)) / DAY_MS;
      return days > 183 ? days - 365 : days < -183 ? days + 365 : days;
    });
}

/** The age of the newest date in the text, in days, or null if it names no date. */
export function ageInDays(text: string, now = new Date()): number | null {
  const ages = agesIn(text, now);
  return ages.length ? Math.min(...ages) : null;
}

const STATE =
  /\b(?:andhra pradesh|arunachal pradesh|assam|bihar|chhattisgarh|goa|gujarat|haryana|himachal pradesh|jharkhand|karnataka|kerala|madhya pradesh|maharashtra|manipur|meghalaya|mizoram|nagaland|odisha|punjab|rajasthan|sikkim|tamil nadu|telangana|tripura|uttar pradesh|uttarakhand|west bengal|delhi)\b/i;

/** Prices, forecasts and delays belong to one day. "In office since 7 December 2023" is not such a day. */
const OF_ONE_DAY =
  /₹|\brs\b|\b(?:price|rate|rupees?|quintal|kg|rain\w*|precipitation|temperature|degrees|forecast|weather|delay(?:ed)?|late|stock|level)\b|°|^(?:on|as on|as of|for)\s/i;
/** "Since 24 February 2019" says when something began, not how old the information is. */
const BEGAN = /\b(?:since|until|till|launched|started|effective|began)\b[^.;]{0,25}?\b(?:19|20)\d{2}\b/gi;
const agedAnswer = (answer: string, now: Date) => {
  const age = ageInDays(answer.replace(BEGAN, ""), now) ?? 0;
  // A date of the last weeks is the day of the information. One from years ago is history.
  return age > 0 && (OF_ONE_DAY.test(answer) || age <= 60);
};

/** Letters that Indian scripts write alike, or that people mix up when they write a name in English. */
const loose = (word: string) =>
  sound(word.normalize("NFD"))
    .replace(/[cq]/g, "k")
    .replace(/g/g, "k")
    .replace(/d/g, "t")
    .replace(/b/g, "p")
    .replace(/o/g, "u")
    .replace(/e/g, "i");

const bones = (words: string) => loose(words).replace(/[aiu]/g, "");
/** True when the spoken words name the same state as the answer, or all of India. */
function namesArea(spoken: string, answer: string): boolean {
  const heard = sound(englishLetters(spoken));
  const state = STATE.exec(answer)?.[0].toLowerCase();
  if (state) {
    if (new RegExp("\\b" + state + "\\b", "i").test(spoken)) return true;
    // In "Goa" there is just one consonant. Even "Kolhapur" would pass
    // if a lone k counted as evidence, and "goat" starts with the same letters.
    if (state === "goa")
      return /\bgova\b/i.test(spoken) || /\bgo(?:v)?a/i.test(englishLetters(spoken.replace(/[a-z]/gi, " ")));
    const consonants = bones(state);
    return (
      heard.includes(sound(state)) ||
      // ਪੰਜਾਬ reads as "panjab", and West Bengal is Pashchimbanga to the people who live there.
      (consonants.length >= 3 && bones(englishLetters(spoken)).includes(consonants)) ||
      (state === "west bengal" && /pas[a-z]{0,4}im/.test(loose(englishLetters(spoken))))
    );
  }
  return /all[- ]india|whole country/i.test(answer) && /india|barat|bharat|des/.test(heard);
}

export const anotherDistrict = (districts: string) => ({
  ask: `The spoken version uses the word for district. Does it name a district other than ${districts}?`,
  yes: `It names another district, or a made-up name, instead of ${districts}, such as New Delhi for Nadia`,
  no: `It names ${districts} in another spelling, or by its local or former name, such as Thoothukudi for Tuticorin, or the word belongs to something else, such as a district hospital`,
});

const DISTRICT = /district|జిల్లా|ज़िल|ज़िल|जिल|மாவட்ட|ಜಿಲ್ಲೆ|ജില്ല|জেলা|જિલ્લ|ਜ਼ਿਲ|ਜ਼ਿਲ|ਜਿਲ|ଜିଲ୍ଲା/iu;

/** Nadia in Bengal was spoken as New Delhi. Returns the districts of the answer if none of them can be heard. */
export function districtInDoubt(spoken: string, answer: string): string[] {
  if (!DISTRICT.test(spoken)) return [];
  const named = [...answer.matchAll(/((?:\p{Lu}[\p{L}\p{M}.]+[ -])*\p{Lu}[\p{L}\p{M}.]+)(?= [Dd]istrict\b)/gu)].map(
    ([name]) => name,
  );
  const words = englishLetters(spoken).split(/[^\p{L}\p{M}]+/u);
  const heard = words.flatMap((word, at) => [word, `${word}${words[at + 1] ?? ""}`]).map(loose);
  const near = (name: string) => {
    const wanted = loose(name);
    // An ending may follow a name, as in Nadiar, but its beginning stays.
    return heard.some(
      (one) => distance(one.slice(0, wanted.length + 1), wanted) <= Math.max(1, Math.floor(wanted.length * 0.28)),
    );
  };
  return [...new Set(named)].filter((name) => !near(name) && !near(name.split(/[ -]/).at(-1)!));
}

const TOLD_NEARBY = {
  ask: "Does the spoken version say that the information is for another, nearby town and not for the village that was asked about?",
  yes: "It names the nearby town as the place of the information, or says that it is for the nearest town",
  no: "It gives the information as if it were for the village itself",
};

/** The usual price of a whole state was told as the price in one town. */
function areaOff(spoken: string, answer: string): string | null {
  return /₹/.test(answer) &&
    !/\b(?:mandi|sandhai|district|yard|market of)\b/i.test(answer) &&
    /\b(?:prices?|rates?|costs?|market|retail|wholesale|statewide|state|kilos?|kg|quintals?)\b/i.test(answer) &&
    STATE.test(answer) &&
    !namesArea(spoken, answer)
    ? "It did not say that the price is for the whole state."
    : null;
}

/** All nine Indic digit blocks used here start at code point 0x...6. */
export const indicDigits = (text: string) =>
  text.replace(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯]/gu, (d) => String((d.charCodeAt(0) - 6) & 15));

// Bind AM/PM to one clock. A qualifier on an arrival must not excuse a wrong departure.
const afterTime = /^\s*(?:in the |at )?(a\.?m\.?|p\.?m\.?|noon|afternoon|evening|night|midnight|morning)\b/iu;
const beforeTime =
  /(?<![\p{L}\p{M}])(morning|noon|afternoon|evening|night|midnight|सुबह|सकाळ|ఉదయ|காலை|ಬೆಳ|രാവിലെ|সকাল|સવાર|ਸਵੇਰ|ସକାଳ|दोपहर|शाम|रात|दुपार|संध्याकाळ|सायंकाळ|రాత్రి|మధ్యాహ్న|సాయంత్ర|மதிய|பிற்பகல்|மாலை|இரவு|ಮಧ್ಯಾಹ್ನ|ಸಂಜೆ|ಸಾಯಂಕಾಲ|ರಾತ್ರಿ|ഉച്ച|വൈകുന്നേര|വൈകിട്ട്|രാത്രി|দুপুর|বিকেল|বিকাল|সন্ধ্যা|রাত|બપોર|સાંજ|રાત|ਦੁਪਹਿਰ|ਸ਼ਾਮ|ਰਾਤ|ଅପରାହ୍ନ|ଦ୍ୱିପ୍ରହର|ଦିପହର|ସନ୍ଧ୍ୟା|ରାତି)[\p{L}\p{M}]{0,5}\s*(?:at\s+)?$/iu;
const morning = /^(?:a\.?m|morning|midnight|सुबह|सकाळ|ఉదయ|காலை|ಬೆಳ|രാവിലെ|সকাল|સવાર|ਸਵੇਰ|ସକାଳ)/iu;
const night = /^(?:night|रात|రాత్రి|இரவு|ರಾತ್ರಿ|രാത്രി|রাত|રાત|ਰਾਤ|ରାତି)/iu;
function clocks(raw: string) {
  const text = indicDigits(raw.normalize("NFC"));
  return [...text.matchAll(/(?<![\d:.])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/g)].map((m) => {
    const hour = Number(m[1]);
    const part =
      afterTime.exec(text.slice(m.index + m[0].length))?.[1] ??
      beforeTime.exec(text.slice(Math.max(0, m.index - 36), m.index))?.[1];
    const pm = part && !morning.test(part) && !(night.test(part) && (hour === 12 || hour < 5));
    const normalized = !part || hour > 12 || hour === 0 ? hour : (hour % 12) + (pm ? 12 : 0);
    return { hour: normalized, minute: m[2]!, label: m[0] + (part ? " " + part : "") };
  });
}

/** Compare whole times. Finding the same hour and minutes in two different times is insufficient. */
export function hourOff(spoken: string, answer: string): string | null {
  const right = clocks(answer);
  if (!right.length) return null;
  for (const { hour, minute } of clocks(spoken)) {
    if (right.some((clock) => clock.hour === hour && clock.minute === minute)) continue;
    return "Keep the checked time, including AM or PM. Use " + right.map((clock) => clock.label).join(" or ") + ".";
  }
  return null;
}

export const UNCHECKED = "The spoken words could not be checked.";

/**
 * An answer that was proven on the page can still change while it is put into
 * words, so what is about to be spoken is checked too. Returns what is wrong, or null.
 */
export async function misspoken(
  spoken: string,
  answer: string,
  language: string,
  judge: Judge = yesNo,
  now = new Date(),
  asked = "",
): Promise<string | null> {
  const today = now.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const facts = {
    number: {
      ask: "Is any price, time or other number in the spoken version different from the checked answer?",
      yes: "A number was changed",
      no: "Every number that is spoken is also in the checked answer, even if written as words or rounded to whole rupees and paise. Leaving numbers out is fine, such as a time, a year or how many hours ago",
    },
    unit: {
      ask: "Does the spoken version attach a number to a different unit from the checked answer, such as maund or kilo instead of quintal?",
      yes: "A number now has another unit",
      no: "Every number keeps its unit, such as kg with kilo and quintal with quintal",
    },
    priceColumn: {
      ask: "Did a quoted price or sales estimate move to a different column, market or grade when spoken?",
      yes: "It calls the market price retail, swaps minimum, maximum or modal, moves prices between markets, confuses gross and net, or describes estimated proceeds as guaranteed profit",
      no: "The meaning of each amount is preserved, or there are no prices",
    },
    place: {
      ask: "Does the spoken version name a city, market, state or station that the checked answer does not name?",
      yes: "It names a place that is missing from the checked answer",
      no: "Every place it names is in the checked answer, or is another name of one, such as Bengaluru for KSR Bangalore City station, or it names none. India, the whole country and the website's own name are not such places",
    },
    scope: {
      ask: "Is a price for a whole state or all of India told as if it were the price in one town, village or market?",
      yes: "The spoken version gives it as the price in a town or village and never mentions the state or India",
      no: "The spoken version names the state or India, in any words, or the checked answer is about one market or is not a price",
    },
    subject: {
      ask: "Does the spoken version anywhere name a crop, food, item or train that the checked answer does not name?",
      yes: "At least one price or time is given for another item, such as onion instead of brinjal, or for another train",
      no: "It is about the same thing. Leaving out a detail is fine",
    },
    moved: {
      ask: "Does the spoken version attach a date, month or year to a different fact from the checked answer?",
      yes: "A date now belongs to something else, such as the start of a scheme instead of a later change to it, or a day since when someone holds an office told as the day of the information",
      no: "Every date stays with its own fact, or dates are left out, or it only adds that this is as of today",
    },
    added: {
      ask: "Does the spoken version claim a fact that the checked answer does not contain?",
      yes: "It adds a condition, cause, detail or promise that is not in the checked answer, or turns one thing into another, such as approved hospitals into ambulances",
      no: "Everything it claims about the subject is in the checked answer. A quotation from the checked answer may be given in the caller's language, in free words. Naming the website, saying whether it belongs to the government, today's date, politeness and offering more help are not such claims",
    },
  };
  if (MAUND.test(spoken) && !/maund/i.test(answer)) return "A number was given with the wrong unit.";
  const off = numbersOff(spoken, answer, now) ?? hourOff(spoken, answer) ?? areaOff(spoken, answer);
  if (off) return off;
  const state = `Today is ${today}.\n${asked ? `The caller's question: ${asked}\n` : ""}Checked answer: ${answer}\nAbout to be spoken in ${language}: ${spoken}`;
  // The forecast of the nearest town is a fair answer only if the caller hears that it is not their village.
  const elsewhere =
    /\bnearest\b[^.]{0,40}\b(?:town|place|city|point|station)\b/i.test(answer) &&
    /\b(?:rain\w*|weather|forecast\w*|temperature|precipitation|showers?|thunder\w*|winds?|cloud\w*|sunny|dry|snow\w*|humidity|degrees?)\b|°/i.test(
      answer,
    ) &&
    !/₹/.test(answer);
  // The names do not sound alike. It may still be the local name, so the judge decides.
  const districts = districtInDoubt(spoken, answer).join(" or ");
  try {
    const [result, other, near] = await Promise.all([
      judge(state, {
        ...facts,
        dated: {
          ask: "Does the spoken version say which day the information is from?",
          yes: "It names the date, or says yesterday",
          no: "It gives no date, or says today",
        },
      }).catch(() => null),
      districts ? judge(state, { district: anotherDistrict(districts) }).catch(() => null) : null,
      elsewhere ? judge(state, { nearby: TOLD_NEARBY }).catch(() => null) : null,
    ]);
    // A failed independent request cannot erase a positive finding. A doubtful
    // district is unsafe for the translation fallback until verified.
    if (districts && (!other || !Number.isFinite(other.district) || other.district < 0 || other.district >= 0.5))
      return `The district is ${districts}. Say its name as it sounds, or leave the district out.`;
    if (elsewhere && (!near || !Number.isFinite(near.nearby) || near.nearby < 0.5 || near.nearby > 1))
      return "The information is for the nearest town and not for the village itself. Say so, and name that town.";
    if (!result) return UNCHECKED;
    if (result.number >= 0.5) return "A number did not match the checked answer.";
    if (result.unit >= 0.5) return "A number was given with the wrong unit.";
    if (result.priceColumn >= 0.5)
      return "Keep each price with its market, grade and column. State estimated proceeds after the listed costs.";
    if (result.place >= 0.5) return "It named a place that is not in the checked answer.";
    if (result.scope >= 0.6 && !namesArea(spoken, answer))
      return "It did not say that the price is for the whole state or area.";
    if (result.added >= 0.8)
      return "It added something that is not in the checked answer. Say only what the answer says.";
    // The same sentence scores between 0.15 and 0.55 from one time to the next. Right ones stay below 0.06.
    if (result.subject >= 0.12) return "It named a different item from the checked answer.";
    if (result.moved >= 0.6) return "A date was given to another fact. Keep each date with the fact it belongs to.";
    if (agedAnswer(answer, now) && result.dated < 0.5) return "It did not say which day the information is from.";
    return null;
  } catch {
    return UNCHECKED;
  }
}
