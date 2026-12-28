import type { Task } from "./navigator.ts";

const request = (words: string) =>
  words
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200c\u200d]/gu, "")
    .replace(/[,.?!।]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();

// Speech recognition sometimes repeats the last word or splits the brand.
// Do not drop arbitrary prefixes, actions or subjects from longer requests.
function shortQuestion(words: string) {
  if (words.length > 256) return "";
  const tokens = request(words).split(" ");
  if (tokens.length > 24) return "";
  const heard: string[] = [];
  let copies = 0;
  for (const token of tokens) {
    if (token === heard.at(-1)) {
      if (++copies > 3) return "";
    } else {
      heard.push(token);
      copies = 1;
    }
  }
  return (
    heard
      .join(" ")
      .replace(/(?:ట్రంక్ ?కాల్|ट्रंक ?कॉल|trunkcall)/gu, "trunk call")
      .replace(/^(?:hello|please|హలో|సరే|ok|okay|अच्छा|कृपया) /u, "")
      // "No, not that" before the real question.
      .replace(/^(?:no|not that|అది కాదు|అదేం కాదు|నిన్నేం కాదు|కాదు|नहीं|वो नहीं) /u, "")
      .replace(/^(?:tell me|can you tell me|बताओ|बताइए) /u, "")
      .replace(/ (?:please|అండి|sir|సార్)$/u, "")
      .replace(/ (?:చెప్పు|చెప్పండి|cheppu|cheppandi|बताओ|बताइए)$/u, "")
  );
}

function asksWhoBuilt(s: string) {
  if (
    /^who (?:made|built|created|developed|trained|designed|prepared) (?:you|trunk call|this (?:app|service|assistant))$/u.test(
      s,
    ) ||
    /^who is (?:your|trunk call['’]s) (?:creator|developer|builder)$/u.test(s)
  )
    return true;
  if (
    /^(?:నిన్ను|నిన్నే|మిమ్మల్ని|trunk call(?: ?(?:ని|ను))?) (?:ఎవరు|ఎవరు నిన్ను) (?:తయారు|తయారు చేసినది|క్రియేట్|ప్రిపేర్|డెవలప్|సృష్టి|బిల్డ్|build) (?:చేశారు|చేసారు|చేసింది|చేశారో|చేసారో|చేశాడు|చేసాడు)$/u.test(
      s,
    ) ||
    /^(?:నిన్ను|మిమ్మల్ని|trunk call(?: ?(?:ని|ను))?) (?:తయారు|డెవలప్|బిల్డ్|క్రియేట్) (?:చేసింది|చేసినది) ఎవరు$/u.test(s) ||
    /^(?:ninnu|mimmalni|trunk call(?: ni)?) evaru (?:tayaru |develop |prepare |build )?(?:chesaru|chesaaru|chesaro|chesaaro|chesindhi)$/u.test(
      s,
    )
  )
    return true;
  return /^(?:(?:तुम्हें|आपको|इसे|trunk call(?: को)?) किसने|किसने (?:तुम्हें|आपको|trunk call(?: को)?)) (?:बनाया|डेवलप किया)(?: है| था)?$/u.test(
    s,
  );
}

/** Only standalone questions about this operator. Never intercept "who made X",
 * instructions with an action, or the caller's own identity. */
export function operatorReply(words: string, language: string): string | null {
  const index = ["en", "te", "hi"].indexOf(language);
  if (index < 0) return null;
  const s = shortQuestion(words);
  // A clipped "build" can sound like "bill". Ask rather than commit to
  // either meaning, and never generalise this to callers' payment requests.
  if (/^(?:డమ్మీ కాల్|trunk call) ఎవరు బిల్ (?:చేశారో|చేసారో|చేశారు|చేసారు)$/u.test(s))
    return [
      "Do you mean who built Trunk Call, or the call charges?",
      "ట్రంక్ కాల్‌ని ఎవరు తయారు చేశారని అడుగుతున్నారా, లేక కాల్ ఛార్జీల గురించా?",
      "आप पूछ रहे हैं कि ट्रंक कॉल किसने बनाया या कॉल का खर्च कितना है?",
    ][index]!;
  if (asksWhoBuilt(s))
    return [
      "I am the AI operator of Trunk Call. Elite Forces made me for the Sarvam Year-End Hackathon using Sarvam's AI models.",
      "నన్ను ఎలైట్ ఫోర్సెస్ బృందం సర్వం ఇయర్ ఎండ్ హ్యాకథాన్ కోసం సర్వం ఏఐతో తయారు చేసింది.",
      "मुझे एलीट फोर्सेस की टीम ने सर्वम के एआई मॉडल से सर्वम ईयर एंड हैकाथॉन के लिए बनाया है।",
    ][index]!;
  if (
    /^(?:who are you|what(?:'s| is) your name|are you human|(?:who|what) is trunk call|trunk call (?:ఎవరు|ఏంటి|అంటే ఏమిటి|evaru|enti|(?:कौन|क्या) है)|నీ పేరు ఏంటి|మీ పేరేంటి|మీ పేరేం పేరు|నీ పేరేంటి|మీరు ఎవరు|నువ్వు ఎవరు|నువ్వెవరు|nee peru enti|mee peru enti|meeru evaru|nuvvu evaru|आप कौन हैं|आपका नाम क्या है)$/u.test(
      s,
    )
  )
    return [
      "I'm Trunk Call, an AI phone operator. What can I check for you?",
      "నేను ట్రంక్ కాల్ ఏఐ ఆపరేటర్ని. మీకు ఏం తెలుసుకోవాలి?",
      "मैं ट्रंक कॉल की एआई ऑपरेटर हूँ। आपको क्या जानना है?",
    ][index]!;
  if (
    /^(?:hello|hi|hello hello|are you there|can you hear me|నమస్తే|హలో|హలో హలో|వినిపిస్తుందా|ఉన్నారా|namaste|हेलो|नमस्ते|सुन रहे हो)$/u.test(
      s,
    )
  )
    return ["I'm listening. What would you like to know?", "వింటున్నాను. చెప్పండి.", "मैं सुन रही हूँ। बताइए।"][index]!;
  return null;
}

/** Only build a new request from the immediately preceding verified weather
 * answer. Asking about tomorrow still requires fetching tomorrow's evidence. */
export function weatherFollowUp(words: string, goal: string): Task | null {
  const last = /^Weather and rain forecast in ([A-Za-z]+(?: [A-Za-z]+){0,2}) (?:today|tomorrow)\?$/.exec(goal);
  if (!last) return null;
  const s = request(words);
  const day =
    /^(?:(?:and |what about )?tomorrow|(?:మరి )?రేపు(?: సంగతి| ఎలా ఉంటుంది| వర్షం పడుతుందా)?|(?:mari )?repu(?: ela untundi)?|(?:और )?कल(?: का क्या)?)$/u.test(
      s,
    )
      ? "tomorrow"
      : /^(?:today|and today|what about today|ఈరోజు|ఈ రోజు|మరి ఈరోజు|ivala|eeroju|आज|और आज)$/u.test(s)
        ? "today"
        : null;
  return day
    ? {
        siteId: "villageweather",
        goal: "Weather and rain forecast in " + last[1] + " " + day + "?",
        search: last[1]!,
        local: last[1]!,
      }
    : null;
}
