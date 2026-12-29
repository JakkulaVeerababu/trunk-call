import { tokens } from "../turn-taking.ts";

type Choices = readonly [okra: string, brinjal: string];
type Wording = { names: Choices; prompt: string };

// Keep the question and the two words we will put back into it in the same language.
const wording: Record<string, Wording> = {
  te: { names: ["బెండకాయ", "వంకాయ"], prompt: "మీరు బెండకాయ ధర అడుగుతున్నారా, వంకాయ ధర అడుగుతున్నారా?" },
  hi: { names: ["भिंडी", "बैंगन"], prompt: "आप भिंडी का दाम पूछ रहे हैं या बैंगन का?" },
  en: { names: ["okra", "brinjal"], prompt: "Did you mean the price of okra or brinjal?" },
  ta: { names: ["வெண்டைக்காய்", "கத்தரிக்காய்"], prompt: "வெண்டைக்காய் விலையா, கத்தரிக்காய் விலையா?" },
  kn: { names: ["ಬೆಂಡೆಕಾಯಿ", "ಬದನೆಕಾಯಿ"], prompt: "ಬೆಂಡೆಕಾಯಿ ಬೆಲೆಯಾ, ಬದನೆಕಾಯಿ ಬೆಲೆಯಾ?" },
  ml: { names: ["വെണ്ടയ്ക്ക", "വഴുതനങ്ങ"], prompt: "വെണ്ടയ്ക്കയുടെ വിലയാണോ വഴുതനങ്ങയുടെ വിലയാണോ?" },
  mr: { names: ["भेंडी", "वांगी"], prompt: "भेंडीचा भाव विचारत आहात की वांग्याचा?" },
  gu: { names: ["ભીંડા", "રીંગણ"], prompt: "ભીંડાનો ભાવ પૂછો છો કે રીંગણનો?" },
  bn: { names: ["ঢেঁড়স", "বেগুন"], prompt: "ঢেঁড়সের দাম জানতে চান, নাকি বেগুনের?" },
  pa: { names: ["ਭਿੰਡੀ", "ਬੈਂਗਣ"], prompt: "ਤੁਸੀਂ ਭਿੰਡੀ ਦਾ ਭਾਅ ਪੁੱਛ ਰਹੇ ਹੋ ਜਾਂ ਬੈਂਗਣ ਦਾ?" },
  od: { names: ["ଭେଣ୍ଡି", "ବାଇଗଣ"], prompt: "ଭେଣ୍ଡି ଦାମ ପଚାରୁଛନ୍ତି ନା ବାଇଗଣ ଦାମ?" },
};

const prices = new Set(
  tokens(`
  price prices rate rates cost dhara dara daam bhav
  రేటు రేట్ రేట్లు రేటెంత రేటెంతుంది ధర ధరలు ధరెంత ధరెంతుంది ధరను
  भाव दाम कीमत क़ीमत रेट किंमत விலை ரேட் ಬೆಲೆ ದರ വില നിരക്ക് ભાવ કિંમત দাম দর ਭਾਅ ਕੀਮਤ ଦାମ ଦର
`),
);
const actions = new Set(
  tokens(`
  call ring notify alert remind reminder message text send buy order save cancel
  కాల్ ఫోన్ అలర్ట్ గుర్తు పంపు పంపండి కొనండి రద్దు
  फोन फ़ोन कॉल याद भेजो रद्द அழைப்பு ಕರೆ വിളിക്കുക फोन કૉલ কল ਕਾਲ କଲ୍
`),
);

// On a narrowband line the leading B in "bendakaya" can sound like P and the
// nasal can disappear. Don't fuzzy-match every -kaya word. Dondakaya, beerakaya
// and many others are different vegetables, and "bendakayi" itself is clear.
const uncertain =
  /(?<![\p{L}\p{M}\p{N}])(?:(?:పెం?|బె)[డద]\s*కా?య(?:ి|లు?)?|(?:pen?|be)da\s*ka{1,2}y[ai](?:lu?)?)(?![\p{L}\p{M}\p{N}])/giu;

const aliases = new Map<string, 0 | 1>();
for (const { names } of Object.values(wording)) {
  aliases.set(names[0].normalize("NFC"), 0);
  aliases.set(names[1].normalize("NFC"), 1);
}
for (const name of tokens(`
  బెండకాయలు బెండకాయల బెండకాయి బెండకాయండి బెండకాయే భెండీ భిండీ భిండి bendakaya bendakayi bhindi bhendi bhindis भिण्डी भिन्डी भिंडियाँ
  வெண்டைக்காயின் ಬೆಂಡೆಕಾಯಿಯ വെണ്ടയ്ക്കയുടെ भेंडीचा ભીંડાનો ঢেঁড়সের
`))
  aliases.set(name, 0);
for (const name of tokens(`
  వంకాయలు వంకాయల వంకాయండి వంకాయే vankaya vankaaya baingan baigan eggplant eggplants aubergine brinjals वांगं
  கத்தரிக்காயின் ಬದನೆಕಾಯಿಯ വഴുതനങ്ങയുടെ वांग्याचा રીંગણનો বেগুনের
`))
  aliases.set(name, 1);
for (const name of ["lady finger", "lady's finger", "ladies finger", "బెండ కాయ", "బెండ కాయలు"]) aliases.set(name, 0);

function named(parts: string[]): Set<0 | 1> {
  const crops = new Set<0 | 1>();
  for (const [i, part] of parts.entries()) {
    const crop = aliases.get(part) ?? aliases.get(part + " " + parts[i + 1]);
    if (crop !== undefined) crops.add(crop);
  }
  return crops;
}

/** Guard both the structured crop and the planner's free-text search goal.
 * A comparison naming both crops does not establish one intended item. */
export function cropMismatch(words: string, itemOrGoal: string): boolean {
  const ask = named(tokens(words));
  if (ask.size !== 1) return false;
  return named(tokens(itemOrGoal)).has(ask.has(0) ? 1 : 0);
}

export interface CropQuestion {
  market?: boolean;
  at: number;
  prompt: string;
  before: string;
  after: string;
  names: Choices;
}

/** Ask instead of letting the planner silently substitute a different crop.
 * No background lookup, action or location inference while waiting. */
export function cropQuestion(words: string, lang: string, now = Date.now()): CropQuestion | null {
  const plain = words.normalize("NFC").replace(/[\u200c\u200d]/gu, "");
  // A Bengali locative ending can be split into two unrelated words by
  // speech recognition. Recover the market from the caller, never a guess.
  const split = lang === "bn" && /^কাল\s+না(?:ই|য়|য়)?[ ,।]+(.{1,60}দাম.{0,30})$/u.exec(plain);
  if (split && /বেগুন|পেঁয়াজ|পেঁয়াজ|আলু|টমেটো|ঢেঁড়স/u.test(split[1]!) && !/সারা দেশ|ভারত|গড়|গড়|ফোন/u.test(plain))
    return {
      market: true,
      at: now,
      prompt: "কোন বাজারের দাম জানতে চান? শহর, জেলা ও রাজ্যের নাম বলুন।",
      before: "",
      after: split[1]!,
      names: wording.bn!.names,
    };
  const [hit, another] = plain.matchAll(uncertain);
  if (!hit || another) return null;
  const parts = tokens(plain);
  if (!parts.some((part) => prices.has(part)) || parts.some((part) => actions.has(part)) || named(parts).size)
    return null;
  const { names, prompt } = Object.hasOwn(wording, lang) ? wording[lang]! : wording.en!;
  return {
    at: now,
    prompt,
    before: plain.slice(0, hit.index),
    after: plain.slice(hit.index + hit[0].length),
    names,
  };
}

/** Only the next explicit choice can complete a lookup. Any place, amount,
 * negation or extra request belongs to a fresh turn, not the earlier one. */
export function resolveCrop(pending: CropQuestion, words: string, now = Date.now()): string | null {
  if (now < pending.at || now - pending.at >= 60_000) return null;
  if (pending.market) {
    // Speech recognition often drops punctuation between town, district and state.
    const place = words.trim().replace(/[।.]+$/u, "");
    const parts = tokens(place);
    if (
      !/^[\p{L}\p{M} ,.-]{3,100}$/u.test(place) ||
      parts.length > 9 ||
      (!place.includes(",") && !/(?:\b(?:west bengal|district)\b|পশ্চিম\s*বঙ্গ|জেলা)/iu.test(place)) ||
      parts.some((w) => actions.has(w) || prices.has(w) || /^(?:yes|no|not|stop|না|নয়|নয়|থামুন|বাতিল|ফোন)$/iu.test(w))
    )
      return null;
    return place + ", " + pending.after;
  }
  const choice = tokens(words)
    .join(" ")
    .replace(/^(?:i meant|i mean|please|నేను|जी|मेरा मतलब) /u, "")
    .replace(/ (?:please|అండి|చెప్పు|చెప్పండి|అన్నాను|అని చెప్పాను|అని అడిగాను|जी|बताओ|बताइए)$/u, "");
  const index = aliases.get(choice);
  return index === undefined ? null : pending.before + pending.names[index] + pending.after;
}
