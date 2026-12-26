/**
 * Compares the numbers that are about to be spoken with those of the checked answer.
 * This is plain counting, so no model can talk its way past it.
 */
const SCALES: [size: number, words: string][] = [
  [100, "hundred|వంద|నూట|सौ|शे|நூறு|நூற்று|ನೂರು|ನೂರ|നൂറ്|നൂറു|নশো|শত|শো|સો|ਸੌ|ଶହ"],
  [1000, "thousand|వేల|వెయ్యి|हज़ार|हजार|ஆயிர|ಸಾವಿರ|ആയിര|হাজার|હજાર|ਹਜ਼ਾਰ|ਹਜ਼ਾਰ|ହଜାର"],
  [100_000, "lakhs?|lacs?|లక్ష|लाख|லட்ச|இலட்ச|ಲಕ್ಷ|ലക്ഷ|লাখ|লক্ষ|લાખ|ਲੱਖ|ଲକ୍ଷ|ଲାଖ"],
  [10_000_000, "crores?|కోట్|కోటి|करोड़|करोड़|करोड|कोटी|கோடி|ಕೋಟಿ|കോടി|কোটি|કરોડ|ਕਰੋੜ|ਕਰੋੜ|କୋଟି"],
];
const SCALE = SCALES.map(([, words]) => words).join("|");
const sizeOf = (word: string) => SCALES.find(([, words]) => new RegExp(`^(?:${words})`, "iu").test(word))?.[0] ?? 1;

/** ౧౨ and १२ become 12. In every Indian script the digit zero sits at the same place. */
const westernDigits = (text: string) => text.replace(/(?![0-9])\p{Nd}/gu, (digit) => String((digit.codePointAt(0)! - 6) & 15));

function tidy(text: string): string {
  return westernDigits(text.normalize("NFC"))
    .replace(/(\d),(?=\d{2,3}(?!\d{2,}(?!,)))/g, "$1")
    // A PIN code or train number read out digit by digit is one number.
    .replace(/(?<![\d.:])\d(?:[ -]\d){3,}(?![\d.:])/g, (digits) => digits.replace(/\D/g, ""));
}

function valuesIn(raw: string): number[] {
  const values: number[] = [];
  let end = -1;
  let scale = 0;
  for (const match of tidy(raw).matchAll(new RegExp(`(\\d+(?:\\.\\d+)?)(?:\\s?(${SCALE}))?`, "giu"))) {
    const size = match[2] ? sizeOf(match[2]) : 1;
    const value = Number(match[1]) * size;
    // "1 lakh 29 thousand 160" is one number.
    const between = end >= 0 ? tidy(raw).slice(end, match.index) : "";
    if (scale > size && value < scale && /^[\p{L}\p{M}]{0,4}\s(and\s)?$/iu.test(between)) values[values.length - 1]! += value;
    else values.push(value);
    end = match.index + match[0].length;
    scale = size;
  }
  return values.map((value) => Number(value.toFixed(4)));
}

const SMALL = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

/** What is wrong with the numbers in the spoken version, or null. */
export function numbersOff(spoken: string, answer: string, now = new Date()): string | null {
  const right = new Set(valuesIn(answer));
  for (const value of [...right]) for (const near of [Math.round(value), Math.floor(value)]) right.add(near);
  // ₹33.07 is 33 rupees and 7 paise.
  for (const [, paise] of tidy(answer).matchAll(/(?:₹|\brs\.?|\binr)\s?\d+\.(\d{1,2})(?!\d)/gi)) right.add(Number(paise!.padEnd(2, "0")));
  // "Three instalments" may be said as 3.
  for (const [value, word] of SMALL.entries()) if (new RegExp(`\\b${word}\\b`, "i").test(answer)) right.add(value);
  // 18:30 is half past six in the evening.
  for (const [, hour] of tidy(answer).matchAll(/\b([01]?\d|2[0-4])[:.][0-5]\d\b/g)) right.add(Number(hour) % 12 || 12).add(Number(hour));
  // "One kilo", and the day of the call, may be added.
  right.add(1);
  for (const part of new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", year: "numeric" }).formatToParts(now)) if (/^\d+$/.test(part.value)) right.add(Number(part.value));
  const wrong = valuesIn(spoken).find((value) => !right.has(value));
  if (wrong !== undefined) return `The number ${wrong} is not in the checked answer.`;
  // Long numbers in words are where models slip: "one thousand one thousand eight hundred".
  if ([...right].some((value) => value >= 100) && new RegExp(`(?<![\\p{L}\\p{M}\\d])(?<!\\d\\s)(?:${SCALE})(?![\\p{L}\\p{M}]{5,})`, "iu").test(tidy(spoken))) return "Write every number in digits, as in the checked answer, and not in words.";
  return null;
}
