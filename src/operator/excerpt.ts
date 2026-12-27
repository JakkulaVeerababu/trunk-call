const COMMON = new Set(
  "a an the is are was were will be of in at on for to and or from what whats which when where who whom whose how why much many does do did it its this that there with under per by as please tell me caller wants know find show get give given latest current today now year india indian".split(
    " ",
  ),
);

/** Pages often use another word for what was asked. */
const ALSO: [RegExp, string][] = [
  [/\b(prizes?|awards?)\b/i, " reward winner"],
  [/\b(deadline|last date|closing)\b/i, " close submission last deadline"],
  [/\b(cost|price|fee)s?\b/i, " charges price"],
];

/** The words that matter in a question, cut short so that "prizes" also finds "prize". */
const keys = (asked: string) => [
  ...new Set(
    ALSO.reduce((all, [way, more]) => (way.test(asked) ? all + more : all), asked)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 2 && !COMMON.has(word))
      .map((word) => word.replace(/(ing|ers?|ies|es|s)$/, "").slice(0, 7)),
  ),
];

/**
 * The parts of a long page that speak about the question, in page order and word for word.
 * Every line is kept whole, so that what is quoted from it can be found on the page again.
 */
export function excerpt(text: string, question: string, limit: number, from = 0): string {
  const page = text
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .slice(from);
  if (page.length <= limit) return page;
  const lines = page.split("\n");
  const low = lines.map((line) => line.toLowerCase());
  const words = keys(question)
    .map((word) => ({ word, on: low.filter((line) => line.includes(word)).length }))
    .filter(({ on }) => on);
  // A word that is on every second line says little about any of them.
  const score = low.map((line) =>
    words.reduce((sum, { word, on }) => sum + (line.includes(word) ? 1 / Math.sqrt(on) : 0), 0),
  );
  // "How much" is answered by a line with an amount, "when" by one with a date.
  const wanted = /\b(how much|amount|price|prizes?|rates?|cost|fees?|salary|money|pension|fine)\b/i.test(question)
    ? /₹|\brs\.?\s?\d|\brupees?\b|\b(lakh|crore)\b/i
    : /\b(when|dates?|times?|days?|deadline|open|close|start|begin|end)\b/i.test(question)
      ? /\b\d{1,2}(st|nd|rd|th)? (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\b(january|february|march|april|may|june|july|august|september|october|november|december) \d|\d{1,2}[:.]\d\d ?[ap]m|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/i
      : null;
  if (wanted)
    low.forEach((line, index) => {
      if (score[index] && wanted.test(line)) score[index]! *= 2;
    });
  const best = score
    .map((value, index) => ({ value, index }))
    .filter(({ value }) => value > 0)
    .sort((a, b) => b.value - a.value || a.index - b.index);
  const keep = new Set<number>();
  let room = limit;
  const take = (index: number) => {
    const line = lines[index];
    if (line === undefined || keep.has(index) || line.length + 1 > room) return;
    keep.add(index);
    room -= line.length + 1;
  };
  for (const { index } of best) {
    if (room < 80) break;
    for (const near of [0, 1, -1, 2, 3, -2]) take(index + near);
  }
  // The rest of the room goes to the start of the page, which says what it is about.
  for (let index = 0; room > 80 && index < lines.length; index += 1) take(index);
  let last = -1;
  return [...keep]
    .sort((a, b) => a - b)
    .map((index) => {
      const gap = last >= 0 && index !== last + 1 ? "[…]\n" : "";
      last = index;
      return gap + lines[index];
    })
    .join("\n");
}
