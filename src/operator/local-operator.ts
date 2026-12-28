import type { Task } from "./navigator.ts";

const request = (words: string) =>
  words
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200c\u200d]/gu, "")
    .replace(/[,.?!।]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();

/** Only standalone questions about this operator. Never intercept "who made X",
 * instructions with an action, or the caller's own identity. */
export function operatorReply(words: string, language: string): string | null {
  const s = request(words)
    .replace(/^(?:hello|please|హలో|సరే|ok|okay|अच्छा) /u, "")
    // "No, not that" before the real question.
    .replace(/^(?:no|not that|అది కాదు|అదేం కాదు|నిన్నేం కాదు|కాదు|नहीं|वो नहीं) /u, "")
    .replace(/ (?:please|అండి|sir|సార్)$/u, "");
  const index = ["en", "te", "hi"].indexOf(language);
  if (index < 0) return null;
  if (
    /^(?:who (?:made|built|created|developed|trained|designed|prepared) (?:you|trunk call|this (?:app|service|assistant))|who is your (?:creator|developer)|(?:నిన్ను|నిన్నే|మిమ్మల్ని|ట్రంక్ కాల్ ని|ట్రంక్ కాల్) (?:ఎవరు|ఎవరు నిన్ను) (?:తయారు|తయారు చేసినది|క్రియేట్|ప్రిపేర్|డెవలప్|సృష్టి) (?:చేశారు|చేసారు|చేసింది|చేశారో|చేసారో)(?: చెప్పు| చెప్పండి)?|(?:ninnu|mimmalni) evaru (?:tayaru |develop |prepare )?(?:chesaru|chesaaru|chesaro|chesindhi)(?: cheppu)?|(?:तुम्हें|आपको|इसे|ट्रंक कॉल को) किसने बनाया(?: है)?)$/u.test(
      s,
    )
  )
    return [
      "I am the AI operator of Trunk Call. Elite Forces made me for the Sarvam Year-End Hackathon using Sarvam's AI models.",
      "నన్ను ఎలైట్ ఫోర్సెస్ బృందం సర్వం ఇయర్ ఎండ్ హ్యాకథాన్ కోసం సర్వం ఏఐతో తయారు చేసింది.",
      "मुझे एलीट फोर्सेस की टीम ने सर्वम के एआई मॉडल से सर्वम ईयर एंड हैकाथॉन के लिए बनाया है।",
    ][index]!;
  if (
    /^(?:who are you|what(?:'s| is) your name|are you human|what is trunk call|నీ పేరు ఏంటి|మీ పేరేంటి|మీ పేరేం పేరు|నీ పేరేంటి|మీరు ఎవరు|నువ్వు ఎవరు|నువ్వెవరు|nee peru enti|mee peru enti|meeru evaru|nuvvu evaru|आप कौन हैं|आपका नाम क्या है)$/u.test(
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
