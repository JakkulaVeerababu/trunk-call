/**
 * Speech recognition and translation trip over a few everyday words. This puts
 * the plain word in their place before a model reads the sentence. The caller
 * still sees their own words.
 */

/** "Darjeeling Main" is how the train Darjeeling Mail is often heard. Main Road and Main Bazaar stay. */
const MAIL =
  /\b(?!(?:The|What|Which|Where|This|That|These|Your|Our|Are|Its|His|Her|Near|From|And)\b)([A-Z][a-z]{2,}) Main\b(?!\s+(?:[Rr]oad|[Rr]d|[Ss]treet|[Ss]t|[Mm]arket|[Bb]azaa?r|[Bb]ranch|[Gg]ate|[Oo]ffice|[Pp]ost|[Bb]uilding|[Ll]ine|[Bb]us|[Cc]ross|[Cc]howk)\b)/g;

/** Bengali "at what hour" is also read as a fare, or as the town of Katwa. "When" cannot be misread. */
const AT_WHAT_HOUR = /(^|\s)ক[’']?টায়(?=[\s?।.,!]|$)/g;

/** Twitter is heard as setter, sweater or waiter. Only in a sentence about a post, and never about a job or a post office. */
const POST = /పోస్ట్|పోస్టు|ట్వీట్|पोस्ट|ट्वीट|\b(?:posts?|posted|tweets?|tweeted)\b/iu;
const OTHER_POST =
  /పోస్ట్\s?ఆఫీస్|పోస్టాఫీస్|పోస్టుల|ఉద్యోగ|జాబ్|జీతం|దరఖాస్తు|భర్తీ|హోటల్|పోస్ట్\s?మ్యాన్|पोस्ट\s?ऑफि|पोस्टमैन|डाक|नौकरी|वेतन|आवेदन|भर्ती|होटल|\b(?:post ?offices?|postman|job|jobs|vacanc\w+|salary|apply|hotel|restaurant|recruit\w*|wool|buy)\b/iu;
const TWITTER: [RegExp, string][] = [
  [
    /(^|[\s,])(?:సెటర్|సెట్టర్|సిటర్|స్విటర్|స్వెట్టర్|స్విట్టర్|వెయిట్టర్|విటర్|ట్విటర్|టిట్టర్|చిట్టర్|ట్వీటర్|(?:స్వెటర్|వెయిటర్)(?=\s?లో))(?=[\s,.?]|లో|$)/gu,
    "$1ట్విట్టర్",
  ],
  [/(^|[\s,])(?:सेटर|स्वीटर|ट्विटर|टिटर|(?:स्वेटर|वेटर)(?=\s(?:पर|में|पे)))(?=[\s,.?।]|$)/gu, "$1ट्विटर"],
  [/\bon (?:setter|sweater|sweeter|waiter|twiter|tweeter)\b/gi, "on Twitter"],
];

export function clearly(words: string, language: string): string {
  let plain = words.replace(MAIL, "$1 Mail");
  if (POST.test(plain) && !OTHER_POST.test(plain))
    for (const [heard, meant] of TWITTER) plain = plain.replace(heard, meant);
  return language === "bn" ? plain.normalize("NFC").replace(AT_WHAT_HOUR, "$1কখন") : plain;
}
