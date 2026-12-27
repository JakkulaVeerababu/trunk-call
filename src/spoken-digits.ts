/** Digits as people say and write them, for codes that are spoken on the phone. */
export const DIGIT_WORDS = new Map(
  [
    "zero one two three four five six seven eight nine",
    "సున్నా ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది తొమ్మిది",
    "शून्य एक दो तीन चार पाँच छह सात आठ नौ",
  ].flatMap((row) => row.split(" ").map((word, digit) => [word, String(digit)] as const)),
);

/** Telugu ౧౨౩ and Hindi १२३ become 123. */
export const asciiDigits = (text: string): string =>
  text.replace(/[०-९౦-౯]/gu, (digit) => String(digit.charCodeAt(0) - (digit >= "౦" ? 0xc66 : 0x966)));
