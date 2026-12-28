import type { Task } from "./navigator.ts";

// Normalise only in event questions. A company name on its own may be a
// completely different request (a bill, a reminder or a job application).
const EVENT =
  /\bhack[ -]?(?:a?th?on|son)s?\b|హ్యాక(?:్స[ోా]న్|్? ?[థత][ాో]?న్?)|హాకథాన్|हैक(?:ा|ै)?थ[ॉो]न|हॅकाथॉन|হ্যাকাথ|હેકાથ|ਹੈਕਾਥ|ಹ್ಯಾಕಥ|ஹேக்கத்த|ഹാക്കത്ത|ହ୍ୟାକାଥ/iu;
const AWS =
  /\b(?:a[. -]*w[. -]*s|amazon web services)\b|ఏ ?డబ్ల్య[ూు]? ?ఎస్|ए ?डब्ल्यू ?एस|एडब्ल्यूएस|এডব্লিউএস|ஏடபிள்யூஎஸ்|ಎಡಬ್ಲ್ಯೂಎಸ್|എഡബ്ല്യുഎസ്|એડબલ્યુએસ|ਏਡਬਲਯੂਐਸ|ଏଡବ୍ଲ୍ୟୁଏସ/iu;
const DEV = /\bwe ?make ?devs\b|వీ ?మేక్ ?డెవ్స్|वी ?मेक ?डेव्स/iu;
const UNCLEAR_DEV = /\bwe ?make (?:doubt|dows?|debs)\b|వ[ీి] ?మేక్ ?(?:డౌట్|డౌటు|డౌట్స్|డెబ్)|वी ?मेक ?डाउट/iu;
const SARVAM = /\bsarvam\b|సర్వం|సర్వమ్|సర్వమ|सर्वम|सर्वं|सर्वम्|சர்வம்|ಸರ್ವಂ|সর্বম|സർവം|સર્વમ|ਸਰਵਮ|ସର୍ବମ/iu;
const OTHER =
  /\b(?:google|microsoft|azure|amazon|openai|devpost|meta|hackerrank)\b|గూగుల్|మైక్రోసాఫ్ట్|అమెజాన్|गूगल|माइक्रोसॉफ्ट|अमेज़न/iu;
const RANK =
  /leader ?board|\b(?:rank(?:ed|ing|s)?|top|places?|stands?|standings|points|score|positions?|leading|leaders?|leads?)\b|టాప్|లీడర్|ర్యాంక|స్థాన|పాయింట|ప్లేస్|स्कोर|रैंक|टॉप|अंक|स्थान|लीडर|தரவரிசை|ಅಂಕ|ಸ್ಥಾನ|റാങ്ക്|গণনা|র‍্যাঙ্ক|સ્થાન|ਅੰਕ|ਸਥਾਨ|ସ୍ଥାନ/iu;
const clean = (s: string) =>
  s
    .normalize("NFC")
    .replace(/[\u200c\u200d]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();

export const namesAnotherHost = (words: string) => [AWS, DEV, UNCLEAR_DEV, OTHER].some((r) => r.test(clean(words)));
export const asksRank = (words: string) => RANK.test(words);
export const mentionsHackathon = (words: string) => EVENT.test(clean(words));
export const mentionsSarvamEvent = (words: string) => SARVAM.test(words) && mentionsHackathon(words);

export function normalizeEvent(words: string): string {
  if (!mentionsHackathon(words)) return words;
  return clean(words)
    .replace(AWS, "AWS")
    .replace(DEV, "WeMakeDevs")
    .replace(/హ్యాక్సోన్|హ్యాక్సాన్|హ్యాక్ థాన్/gu, "హ్యాకథాన్");
}

// Protect the question on both sides of the model: before opening a page,
// and again before accepting an answer for speech, a replay or a callback.
export function eventMismatch(words: string, proposed: string): boolean {
  if (mentionsSarvamEvent(proposed) && !mentionsSarvamEvent(words)) return true;
  if (!mentionsHackathon(words)) return false;
  if (!mentionsHackathon(proposed) || (SARVAM.test(words) && !SARVAM.test(proposed))) return true;
  if (AWS.test(words) && !AWS.test(proposed)) return true;
  if (DEV.test(words) && !DEV.test(proposed)) return true;
  return namesAnotherHost(words) && SARVAM.test(proposed) && !SARVAM.test(words);
}

export function eventProofProblem(goal: string, answer: string, quotes: string[], url: string): string | null {
  if (!mentionsHackathon(goal)) return null;
  if (!SARVAM.test(goal) && (mentionsSarvamEvent(answer) || /sarvam\.ai\/year-end-hackathon/i.test(url)))
    return "That is a different hackathon.";
  const source = quotes.join(" ");
  for (const [key, label] of [
    [AWS, "AWS"],
    [DEV, "WeMakeDevs"],
    [SARVAM, "Sarvam"],
  ] as const) {
    if (key.test(goal) && !key.test(source)) return "The quoted evidence must identify " + label + " for this event.";
  }
  return null;
}

export type EventPrompt = { prompt: string; at: number; task: Task };
const query = (both: boolean): Task => ({
  siteId: "web",
  readOnlyWeb: true,
  goal:
    "What is the latest " +
    (both ? "WeMakeDevs AWS" : "AWS") +
    " hackathon? Verify the event name and dates from the organizer. If it ended, say so.",
});

// Only complete, read-only questions qualify. An unrecognised qualifier
// (city, year, prize, team, reminder, another question) belongs to the planner.
export function eventSearch(input: string, lang: string): Task | EventPrompt | null {
  const s = normalizeEvent(input);
  if (!AWS.test(s) || !mentionsHackathon(s) || s.length > 175) return null;
  const unsure = UNCLEAR_DEV.test(s);
  const rest = s
    .replace(AWS, " ")
    .replace(DEV, " ")
    .replace(UNCLEAR_DEV, " ")
    .replace(new RegExp(EVENT.source, "giu"), " ")
    .replace(
      /\b(?:please|the|latest|new|recent|current|tell|me|about|what|is|give|details|of|ka|ke|baare|mein|batao|gurinchi|cheppu)\b/giu,
      " ",
    )
    .replace(/గురించి|లేటెస్ట్|లేటె?స్ట్|తాజా|వివరాలు|చెప్పండి|చెప్పు|ఏమిటి|ఏంటి|బ్రో|लेटेस्ट|के बारे में|बताइए|बताओ|नवीनतम|क्या है/gu, " ")
    .replace(/[\s.,!।?]+/gu, "");
  if (rest) return null;
  if (!unsure) return query(DEV.test(s));
  const prompts: Record<string, string> = {
    te: "మీరు WeMakeDevs AWS హ్యాకథాన్ గురించే అడుగుతున్నారా?",
    hi: "क्या आप WeMakeDevs AWS हैकाथॉन के बारे में पूछ रहे हैं?",
    ta: "WeMakeDevs AWS ஹேக்கத்தான் பற்றிக் கேட்கிறீர்களா?",
    kn: "ನೀವು WeMakeDevs AWS ಹ್ಯಾಕಥಾನ್ ಬಗ್ಗೆ ಕೇಳುತ್ತಿದ್ದೀರಾ?",
    ml: "WeMakeDevs AWS ഹാക്കത്തോണിനെ കുറിച്ചാണോ ചോദിക്കുന്നത്?",
    mr: "तुम्ही WeMakeDevs AWS हॅकाथॉनबद्दल विचारत आहात का?",
    gu: "શું તમે WeMakeDevs AWS હેકાથોન વિશે પૂછો છો?",
    bn: "আপনি কি WeMakeDevs AWS হ্যাকাথনের কথা বলছেন?",
    pa: "ਕੀ ਤੁਸੀਂ WeMakeDevs AWS ਹੈਕਾਥੌਨ ਬਾਰੇ ਪੁੱਛ ਰਹੇ ਹੋ?",
    od: "ଆପଣ WeMakeDevs AWS ହ୍ୟାକାଥନ୍ ବିଷୟରେ ପଚାରୁଛନ୍ତି କି?",
  };
  const prompt = prompts[lang] ?? "Did you mean the WeMakeDevs AWS hackathon?";
  return { prompt, at: Date.now(), task: query(true) };
}

export function confirmEvent(asked: EventPrompt, words: string): Task | null {
  const elapsed = Date.now() - asked.at;
  return elapsed >= 0 &&
    elapsed < 60_000 &&
    /^(?:yes|yeah|correct|that's right|yes please|avunu|avunandi|అవును|అవునండి|అవును అండి|అదే|అవును అదే|అదే చెప్పు|हाँ|हां|जी हाँ|जी हां|हाँ जी|सही|ஆம்|ஆமாம்|ಹೌದು|അതെ|हो|होय|હા|হ্যাঁ|হ্যাঁ ঠিক|ਹਾਂ|ਹਾਂ ਜੀ|ହଁ|WeMakeDevs)[.?!। ]*$/iu.test(
      clean(words),
    )
    ? asked.task
    : null;
}
