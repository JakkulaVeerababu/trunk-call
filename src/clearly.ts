/**
 * Speech recognition and translation trip over a few everyday words. This puts
 * the plain word in their place before a model reads the sentence. The caller
 * still sees their own words.
 */

/** "Darjeeling Main" is how the train Darjeeling Mail is often heard. Main Road and Main Bazaar stay. */
const MAIL = /\b(?!(?:The|What|Which|Where|This|That|These|Your|Our|Are|Its|His|Her|Near|From|And)\b)([A-Z][a-z]{2,}) Main\b(?!\s+(?:[Rr]oad|[Rr]d|[Ss]treet|[Ss]t|[Mm]arket|[Bb]azaa?r|[Bb]ranch|[Gg]ate|[Oo]ffice|[Pp]ost|[Bb]uilding|[Ll]ine|[Bb]us|[Cc]ross|[Cc]howk)\b)/g;

/** Bengali "at what hour" is also read as a fare, or as the town of Katwa. "When" cannot be misread. */
const AT_WHAT_HOUR = /(^|\s)ক[’']?টায়(?=[\s?।.,!]|$)/g;

export function clearly(words: string, language: string): string {
  const plain = words.replace(MAIL, "$1 Mail");
  return language === "bn" ? plain.normalize("NFC").replace(AT_WHAT_HOUR, "$1কখন") : plain;
}
