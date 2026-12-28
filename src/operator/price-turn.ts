import { inNumberWords } from "../numbers-aloud.ts";
import { rupeeValue } from "./market-turn.ts";

// Reverse our own spoken-number vocabulary. No guessed amount ever comes
// from the model. Groups must be in descending order, in Indian units.
const plain = (value: string) =>
  value
    .normalize("NFC")
    .toLowerCase()
    .replace(/[౦-౯०-९]/gu, (d) => String(d.charCodeAt(0) - (d >= "౦" ? 0x0c66 : 0x0966)))
    .replace(/हज़ार/gu, "हजार")
    .replace(/([a-z])-([a-z])/gu, "$1 $2")
    .replace(/\s+/gu, " ")
    .trim();
const small = new Map<string, number>();
for (const lang of ["en", "hi", "te"] as const)
  for (let n = 1; n < 100; n++) small.set(plain(inNumberWords(n, lang)), n);
small.set("ఒక", 1);
const unit = new Map<string, number>([
  ["thousand", 1000],
  ["వేలు", 1000],
  ["వేల", 1000],
  ["హజార్", 1000],
  ["हजार", 1000],
  ["k", 1000],
  ["hundred", 100],
  ["వందలు", 100],
  ["వందల", 100],
  ["सौ", 100],
  ["lakh", 100000],
  ["lakhs", 100000],
  ["లక్ష", 100000],
  ["లక్షలు", 100000],
  ["లక్షల", 100000],
  ["लाख", 100000],
  ["crore", 10000000],
  ["crores", 10000000],
  ["కోటి", 10000000],
  ["కోట్లు", 10000000],
  ["కోట్ల", 10000000],
  ["करोड़", 10000000],
]);
function priceValue(text: string): number | null {
  const direct = rupeeValue(text);
  if (direct !== null) return Number.isSafeInteger(direct) && direct > 0 && direct < 1e9 ? direct : null;
  const parts = text
    .replace(/(\d)(?=k$|వేల|हजार|लाख|లక్ష)/gu, "$1 ")
    .replace(/(^| )వెయ్యి(?= |$)/gu, "$1ఒక వేలు")
    .replace(/^లక్ష(?= |$)/u, "ఒక లక్ష")
    .replace(/(^| )(?:వంద|నూట)(?= |$)/gu, "$1ఒక వందల")
    .split(" ");
  const count = (s: string) => small.get(s) ?? (/^[1-9]\d?$/u.test(s) ? Number(s) : 0);
  let total = 0,
    previous = 1e9,
    at = 0;
  for (let i = 0; i < parts.length; i++) {
    const scale = unit.get(parts[i]!);
    if (!scale) continue;
    const value = count(parts.slice(at, i).join(" "));
    if (!value || scale >= previous || (scale === 100 && value > 9)) return null;
    previous = scale;
    total += value * scale;
    at = i + 1;
  }
  if (at < parts.length) {
    const n = count(parts.slice(at).join(" "));
    if (!n) return null;
    total += n;
  }
  return total > 0 && total < 1e9 ? total : null;
}

/** Parse a whole reply to an active offer. A number embedded in a different
 * request, a date, two amounts or a negation cannot authorize a price watch. */
export function priceThreshold(words: string): number | null {
  const text = plain(words)
    .replace(/[.!।]+$/gu, "")
    .replace(
      /^(?:yes(?: please)?|yeah|okay|ok|actually|i meant|sorry|అవును(?: అండి)?|అవునండి|సరే(?: అండి)?|సరేనండి|हाँ(?: जी)?|हां(?: जी)?|जी हाँ|जी हां|ठीक है)[, ]+/u,
      "",
    )
    .replace(/^(?:please |ప్లీజ్ |దయచేసి |कृपया )/u, "")
    .replace(
      /^(?:(?:notify|call|ring) me (?:if |when )?(?:(?:it|the price) (?:falls|drops|goes) )?|(?:जब |अगर )?(?:इसकी कीमत |इसका दाम )|जब |अगर |అది |దాని ధర |ధర )/u,
      "",
    )
    .replace(/^(?:below |under |less than |కంటే తక్కువ )/u, "")
    .replace(/^(?:₹|rs\.?|inr)\s*/u, "")
    .replace(
      /(?:,? please|,? (?:call|ring|notify) me| (?:నాకు )?(?:కాల్|ఫోన్|call) (?:చేయండి|చెయ్యండి|చేయి|చెయ్యి|చేయాలి)| (?:तो )?(?:मुझे )?(?:कॉल|फ़ोन|फोन) (?:करो|करना|करें|कर देना|कीजिए))$/u,
      "",
    )
    .replace(
      /(?: (?:or less|or below|కంటే తగ్గితే|కన్నా తగ్గితే|కంటే తక్కువైతే|లోపు|తగ్గితే|తగ్గినప్పుడు|से कम(?: हो जाए| होने पर| हो)?))$/u,
      "",
    )
    .replace(/\s*(?:కి|కు)$/u, "")
    .replace(/\s*(?:rupees?|రూపాయల[ు]?|रुपये|रुपए)$/u, "");
  return priceValue(text);
}

export function soundsLikeThreshold(words: string): boolean {
  return (
    /(?:₹|\b(?:rs|rupees?|thousand|lakhs?|below|under|crore)\b|రూపాయ|కంటే తక్కువ|తగ్గితే|వేల|లక్ష|रुपय|हज़?ार|लाख|से कम)/iu.test(
      words,
    ) &&
    !/(?:\b(?:weather|train|market|mandi|kg|quintal|tonne|channel|tonight|tomorrow)\b|మార్కెట్|కిలో|క్వింటాలు|రైలు|వర్షం|ఛానల్|मंडी|किलो|क्विंटल|मौसम|बारिश|ट्रेन)/iu.test(
      words,
    )
  );
}

// The product comes from the verified price sentence, never the suggested
// watch. Only unambiguous single-product offers qualify for an automatic save.
export function offerModel(answer: string): string | null {
  if (/\b(?:monthly|discount|was|cashback|mrp|emi)\b/iu.test(answer)) return null;
  const line = answer.trim().replace(/^(?:the )?(?:(?:current |selling )?price of (?:the )?)?/iu, "");
  const found =
    /^([\p{L}\p{N}][\p{L}\p{M}\p{N} +()./-]{1,39}?)\s+(?:(?:costs?|is(?: (?:available|priced))?|sells|retails|starts|price)(?: (?:for|at|from|is|around))? |[-–—:] )?(?:₹|rs\.?(?: |\d)|inr |\d[\d,]* rupees)/iu.exec(
      line,
    );
  const model = found?.[1]?.trim();
  return model &&
    !/\b(?:it|this|that|used|second[ -]?hand|and|or|vs|at|on|for|is|the|price|costs?|only|from|between)\b/iu.test(
      model,
    ) &&
    !/\s\/\s/u.test(model)
    ? model
    : null;
}

export type PriceDraft = { item: string; number: number };
export function sameOffer(draft: PriceDraft, args: Record<string, unknown>): boolean {
  return (
    args.test === "below" &&
    args.site_id === "web" &&
    args.per === "other" &&
    typeof args.item === "string" &&
    plain(args.item) === plain(draft.item) &&
    args.number === draft.number
  );
}
export function priceArgs({ item, number }: PriceDraft) {
  return {
    goal: "Price of " + item + " in India",
    item,
    about: item + " goes below " + number + " rupees",
    number,
  };
}

/** A closed offer cannot start another conversation about a threshold.
 * Match the intent in either order, including code-switched phrases. */
export function pricePrompt(text: string): boolean {
  const amount =
    /\b(?:amount|price|cost|rupees?|rate|rs|budget|threshold|below|cheaper|drops?|falls?)\b|₹|ధర|రూపాయ|తగ్గి|తగ్గితే|ఎంతకు|ఎంతకి|అమౌంట్|ప్రైస్|రేటు|रुपय|कीमत|दाम|रकम|भाव|घटने/iu;
  const callback =
    /\b(?:call|ring|notify|alert|phone|inform|callback)\b|కాల్|ఫోన్|అలర్ట్|తెలియజే|చెప్పమంట|సూచించ|కబురు|सूचित|फ़ोन|फोन|कॉल|अलर्ट|बता दूं/iu;
  return (
    amount.test(text) &&
    (callback.test(text) || /(?:\b(?:what|how much|how many|which)\b|ఎన్ని|ఎంత|ఏ ధర|कितने|किस|कितनी)/iu.test(text))
  );
}

// A single self-contained command. The caller must name the item, a strict
// below condition and the instruction to ring them, all in the same turn.
export function namedPriceAlert(words: string): PriceDraft | null {
  const text = words
    .normalize("NFC")
    .trim()
    .replace(/[.!।]+$/gu, "")
    .replace(/\s+/gu, " ");
  const match =
    /^(?:please )?(?:call|ring|notify) me (?:when|if) (?:the )?(?:price of (?:the )?)?(.{3,40}?) (?:drops?|falls?|goes?|is) (?:below|under|less than) (.+)$/iu.exec(
      text,
    ) ??
    /^(.{3,40}?) ధర (.+?) (?:కంటే |కన్నా )?తగ్గితే (?:నాకు )?(?:కాల్|ఫోన్) (?:చేయండి|చేయి|చెయ్యి|చెయ్యండి)$/u.exec(text) ??
    /^(?:जब|अगर) (.{3,40}?) (?:की कीमत|का दाम) (.+?) से कम (?:हो|हो जाए) (?:तो )?(?:मुझे )?(?:फोन|फ़ोन|कॉल) (?:करें|करो|करना|कीजिए)$/u.exec(
      text,
    );
  if (!match) return null;
  const item = match[1]!.trim();
  // No pronouns, list, free text or unbounded generic categories.
  if (
    !/^[a-z0-9][a-z0-9+ .()-]+$/iu.test(item) ||
    !/\d/u.test(item) ||
    /\b(?:and|or|if|for|not|never|stop|no|don't|cancel|buy|tell|call|alert|ignore|do)\b/iu.test(item)
  )
    return null;
  const number = priceThreshold(match[2]!);
  return number === null ? null : { item, number };
}
