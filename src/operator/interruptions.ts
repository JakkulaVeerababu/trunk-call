import { tokens } from "../turn-taking.ts";

// Stop the current lookup only. A named reminder, a phone call and a saved
// alert all have separate cancellation and consent rules.
const phrases = [
  "stop|stop now|stop it|stop that|stop talking|stop speaking|stop reading|stop searching|stop looking|stop the search|cancel lookup|cancel the lookup|cancel this lookup|cancel search|cancel the search|cancel this search",
  "ఆపు|ఆపండి|ఆపేయ్|ఆపేయి|ఆపెయ్|ఆపెయ్యి|ఆపెయ్యండి|ఆపేయండి|ఆపెయండి|ఆపివేయండి|ఆపేసేయ్|ఆపేసేయండి|ఆపేయ్ రా|ఆగు|ఆగండి|చాలు|వెతకడం ఆపండి|రద్దు చేయండి|స్టాప్|స్టాప్ చెయ్|స్టాప్ చేయి|స్టాప్ చెయ్యి|స్టాప్ చేయండి|స్టాప్ చెయ్యండి",
  "aapu|aapandi|aapey|apey|aapeyi|aapeyyi|aapeyandi|aapeyyandi|aapesey|aagu|aagandi|chaalu",
  "रुको|रुकिए|रुकिये|रुक जाओ|रोक दो|रोकिए|बंद करो|बंद कीजिए|बस करो|खोज रोकें|ruk jao|ruko|ruk jaiye|rok do|bas karo|band karo",
  "நிறுத்து|நிறுத்துங்க|நிறுத்துங்கள்|போதும்",
  "ನಿಲ್ಲಿಸು|ನಿಲ್ಲಿಸಿ|ಸಾಕು",
  "നിർത്തൂ|നിർത്തുക|നിർത്തിക്കോ|മതി",
  "थांब|थांबा|थांबवा|बंद करा|पुरे झाले",
  "રોકો|થોભો|બંધ કરો|બસ કરો",
  "থামো|থামুন|বন্ধ করো|বন্ধ করুন",
  "ਰੁਕੋ|ਰੋਕੋ|ਬੰਦ ਕਰੋ|ਬੱਸ ਕਰੋ",
  "ଅଟକାନ୍ତୁ|ରୁହନ୍ତୁ|ବନ୍ଦ କରନ୍ତୁ|ବନ୍ଦ କର",
].flatMap((group) => group.split("|").map((phrase) => tokens(phrase).join(" ")));
const commands = new Set(phrases);
const longest = Math.max(...phrases.map((phrase) => phrase.split(" ").length));
const courtesy = new Set(tokens("please ప్లీజ్ దయచేసి అండి कृपया प्लीज प्लीज़ जी ದಯವಿಟ್ಟು தயவுசெய்து ദയവായി કૃપા দয়া ਜੀ ଦୟାକରି"));
const lead = new Set(tokens("ఇంకా ఇక ఇంక ఆ సరే కాస్త inka ika inkā ok okay अब आता இப்போ ಈಗ ഇനി હવે এবার ਹੁਣ ଏବେ"));
const polite = new Set(["કૃપા કરીને", "দয়া করে", "ਕਿਰਪਾ ਕਰਕੇ", "ଦୟା କରି"].map((s) => s.normalize("NFC")));

/** ASR may punctuate each repetition differently. Match complete commands
 * greedily and keep original offsets so the next question stays verbatim. */
function scan(text: string) {
  const matches = [...text.matchAll(/[\p{L}\p{M}\p{N}'’\u200c\u200d]+/gu)];
  const words = matches.map((match) =>
    match[0]
      .normalize("NFC")
      .toLowerCase()
      .replace(/’/g, "'")
      .replace(/[\u200c\u200d]/g, ""),
  );
  let count = 0;
  let end = 0;
  let at = 0;
  while (at < words.length) {
    const word = words[at]!;
    if (polite.has(word + " " + words[at + 1])) {
      at += 2;
      continue;
    }
    if (courtesy.has(word) || lead.has(word)) {
      at++;
      continue;
    }
    let size = Math.min(longest, words.length - at);
    while (size && !commands.has(words.slice(at, at + size).join(" "))) size--;
    if (!size) break;
    count++;
    at += size;
    end = at;
  }
  return { count, end, at, complete: at === words.length, words, matches };
}

export function stopRequest(text: string): boolean {
  const { count, complete } = scan(text);
  return count > 0 && complete;
}

const questions = new Set(
  tokens(`ఎంత ఏంటి ఏమిటి ఎవరు ఎప్పుడు ఎక్కడ ఎలా చెప్పు చెప్పండి వస్తుందా ఉందా గురించి entha evaru eppudu cheppu cheppandi
    क्या कितना कितनी कहाँ कहां कब कौन कैसे बताओ बताइए होगी होगा
    என்ன எப்போது எங்கே எவ்வளவு சொல்லுங்க சொல்லுங்கள்
    ಎಷ್ಟು ಏನು ಯಾವಾಗ ಎಲ್ಲಿ ಹೇಳಿ
    എന്ത് എത്ര എപ്പോൾ എവിടെ പറയൂ
    काय किती कधी कुठे सांगा
    શું કેટલું ક્યારે ક્યાં કહો
    কী কি কত কখন কোথায় বলুন
    ਕੀ ਕਿੰਨਾ ਕਦੋਂ ਕਿੱਥੇ ਦੱਸੋ
    କଣ କେତେ କେବେ କେଉଁଠି କୁହନ୍ତୁ`),
);
const protectedWords = new Set(
  tokens(`not never don't dont no cancel call callback ring phone hang alert reminder remind send submit delete
    కాదు వద్దు ఆపొద్దు ఆపకు ఆపవద్దు చేయొద్దు కాల్ ఫోన్ రిమైండర్ రద్దు కట్ పంపు పంపండి
    नहीं नही मत कॉल फोन फ़ोन रिमाइंडर रद्द भेजो
    வேண்டாம் அழைப்பு ಬೇಡ ಕರೆ വേണ്ട വിളി नको कॉल નહીં નહિ કૉલ না কল ਨਹੀਂ ਕਾਲ ନାହିଁ କଲ୍`),
);

/** A trailing question is a separate utterance only after a clear boundary
 * or an emphatic repeated stop. Never manufacture a confirmation from it. */
export function questionAfterStop(text: string): string | null {
  const { count, end, at, complete, words, matches } = scan(text);
  if (!count || complete) return null;
  let start = end;
  for (let i = end; i <= at; i++) {
    const last = matches[i - 1]!;
    const between = text.slice(last.index + last[0].length, matches[i]!.index);
    if (/[.,?!।॥;:…\n—]/u.test(between)) {
      start = i;
      break;
    }
    if (i === at && count < 2) return null;
  }
  const tail = words.slice(start);
  if (tail.length < 2 || tail.some((word) => protectedWords.has(word))) return null;
  const rest = text.slice(matches[start]!.index).trim();
  const english = /^(?:please )?(?:(?:what|when|where|who|which|why|how)(?:'s)?|tell me about|will it|is there) /u.test(
    tail.join(" "),
  );
  return english || tail.some((word) => questions.has(word)) ? rest : null;
}
