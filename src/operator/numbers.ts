/**
 * Compares the numbers that are about to be spoken with those of the checked answer.
 * This is plain counting, so no model can talk its way past it.
 */
const SCALES: [size: number, words: string][] = [
  [
    100,
    "hundreds?(?![\\p{L}\\p{M}])|వంద(?!ే|న)|నూట|सौ(?![\\p{L}\\p{M}])|शे(?![\\p{L}\\p{M}])|நூறு|நூற்று|ನೂರು|ನೂರ|നൂറ്|നൂറു|নশো|শত(?![\\p{L}\\p{M}])|শো(?![\\p{L}\\p{M}])|સો(?![\\p{L}\\p{M}])|ਸੌ(?![\\p{L}\\p{M}])|ଶହ(?!ୀ)",
  ],
  [1000, "thousand|వేల(?!ం|ూ)|వెయ్యి|हज़ार(?!ी)|हजार(?!ी|े(?![\\p{L}\\p{M}]))|ஆயிர|ಸಾವಿರ|ആയിര(?!ു|ി)|হাজার|હજાર|ਹਜ਼ਾਰ|ਹਜ਼ਾਰ|ହଜାର"],
  [
    100_000,
    "lakhs?(?![\\p{L}\\p{M}])|lacs?(?![\\p{L}\\p{M}])|లక్ష(?!్|ణ)|लाख|லட்ச|இலட்ச|ಲಕ್ಷ(?!್|ಣ)|ലക്ഷ(?!്|ണ)|লাখ|লক্ষ(?!্|ণ)|લાખ|ਲੱਖ|ଲକ୍ଷ(?!୍|ଣ)|ଲାଖ",
  ],
  [1_000_000, "millions?(?![\\p{L}\\p{M}])|మిలియన్|मिलियन"],
  [1_000_000_000, "billions?(?![\\p{L}\\p{M}])|బిలియన్|बिलियन"],
  [10_000_000, "crores?|cr(?![\\p{L}\\p{M}])|కోట్|కోటి|करोड़|करोड़|करोड|कोटी|கோடி|ಕೋಟಿ|കോടി|কোটি|કરોડ|ਕਰੋੜ|ਕਰੋੜ|କୋଟି"],
];
const SCALE = SCALES.map(([, words]) => words).join("|");
const sizeOf = (word: string) => SCALES.find(([, words]) => new RegExp(`^(?:${words})`, "iu").test(word))?.[0] ?? 1;

/** ౧౨ and १२ become 12. In every Indian script the digit zero sits at the same place. */
export const indicDigits = (text: string) =>
  text.replace(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯]/gu, (digit) => String((digit.charCodeAt(0) - 6) & 15));

function tidy(text: string): string {
  return (
    indicDigits(text.normalize("NFC"))
      .replace(/(\d),(?=\d{2,3}(?!\d{2,}(?!,)))/g, "$1")
      // A PIN code or train number read out digit by digit is one number.
      .replace(/(?<![\d.:])\d(?:[ -]\d){3,}(?![\d.:])/g, (digits) => digits.replace(/\D/g, ""))
  );
}

function valuesIn(raw: string): number[] {
  const text = tidy(raw);
  const values: number[] = [];
  let end = -1;
  let scale = 0;
  for (const match of text.matchAll(
    new RegExp(`(\\d+(?:\\.\\d+)?)(?:\\s?(${SCALE})(?:[\\p{L}\\p{M}]{0,3}\\s(${SCALE}))?)?`, "giu"),
  )) {
    const size = (match[2] ? sizeOf(match[2]) : 1) * (match[3] ? sizeOf(match[3]) : 1);
    const value = Number(match[1]) * size;
    // "1 lakh 29 thousand 160" is one number.
    const between = end >= 0 ? text.slice(end, match.index) : "";
    if (scale > size && value < scale && /^[\p{L}\p{M}]{0,4}\s(and\s)?$/iu.test(between))
      values[values.length - 1]! += value;
    else values.push(value);
    end = match.index + match[0].length;
    scale = size;
  }
  return values.map((value) => Number(value.toFixed(4)));
}

const SMALL = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
];
const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const TENS: [number, string][] = [
  [15, "fifteen"],
  [20, "twenty"],
  [30, "thirty"],
  [45, "forty[- ]five"],
  [60, "sixty"],
  [90, "ninety"],
];

/** What is wrong with the numbers in the spoken version, or null. */
export function numbersOff(spoken: string, answer: string, now = new Date()): string | null {
  const right = new Set(valuesIn(answer));
  const long = [...right].some((value) => value >= 100);
  // A helpline, PIN or train number may be read out in single digits or small groups.
  const runs = new Set([...tidy(answer).matchAll(/\d(?:[ -]?\d){2,}/g)].map(([run]) => run.replace(/\D/g, "")));
  spoken = indicDigits(spoken.normalize("NFC")).replace(/\d(?:[ ,-]{1,2}\d+|\d)+/g, (run) =>
    runs.has(run.replace(/\D/g, "")) ? run.replace(/\D/g, "") : run,
  );
  for (const run of runs) right.add(Number(run));
  for (const value of [...right]) for (const near of [Math.round(value), Math.floor(value)]) right.add(near);
  // ₹33.07 is 33 rupees and 7 paise.
  for (const [, paise] of tidy(answer).matchAll(/(?:₹|\brs\.?|\binr)\s?\d+\.(\d{1,2})(?!\d)/gi))
    right.add(Number(paise!.padEnd(2, "0")));
  // "Three instalments" may be said as 3.
  for (const [value, word] of [
    ...SMALL.entries(),
    ...ORDINALS.map((word, index): [number, string] => [index + 1, word]),
    ...TENS,
  ])
    if (new RegExp(`\\b${word}\\b`, "i").test(answer)) right.add(value);
  // 18:30 is half past six in the evening.
  for (const [, hour] of tidy(answer).matchAll(/\b([01]?\d|2[0-4])[:.][0-5]\d\b/g))
    right.add(Number(hour) % 12 || 12).add(Number(hour));
  // "6 PM" is also 6:00.
  if (/\b(?:1[0-2]|[1-9])\s?[ap]\.?m\b/i.test(answer)) right.add(0);
  // "One kilo", and the day of the call, may be added.
  right.add(1);
  for (const part of new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    year: "numeric",
  }).formatToParts(now))
    if (/^\d+$/.test(part.value)) right.add(Number(part.value));
  const wrong = valuesIn(spoken).find((value) => !right.has(value));
  if (wrong !== undefined) return `The number ${wrong} is not in the checked answer.`;
  // Long numbers in words are where models slip: "one thousand one thousand eight hundred".
  // Tamil and Malayalam can join the multiplier to "thousand" without a space.
  // An embedded scale is invisible to the word-boundary check below.
  if (
    long &&
    (/ாயிர(?:ம்|த்த)|ായിര(?:ം|ത്ത)/u.test(spoken) ||
      new RegExp(
        `(?<![\\p{L}\\p{M}\\d])(?<!\\d\\s)(?<!(?:${SCALE})[\\p{L}\\p{M}]{0,3}\\s)(?:${SCALE})(?![\\p{L}\\p{M}]{5,})`,
        "iu",
      ).test(tidy(spoken)))
  )
    return "Write every number in digits, as in the checked answer, and not in words.";
  return null;
}
