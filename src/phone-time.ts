import { inNumberWords } from "./numbers-aloud.ts";
import type { Keeper, Owner } from "./watch.ts";
import { hourOf, inIndia, isoDay } from "./when.ts";

const minute = 60_000;
const day = 1440 * minute;
const halfDay = day / 2;
export const CALLBACK_ONLY = "call back";

// Use the same vocabulary for hearing a number and reading it back.
const numbers = new Map<string, number>();
for (const language of ["te", "hi", "en"] as const)
  for (let n = 0; n < 100; n++) numbers.set(inNumberWords(n, language).normalize("NFC").replaceAll("-", " "), n);
for (const [n, names] of [
  [1, "ఒక ఒక్ వన్"],
  [2, "టూ"],
  [3, "త్రీ"],
  [4, "ఫోర్"],
  [5, "पांच అయిదు ఫైవ్"],
  [6, "छ: छः छे సిక్స్"],
  [7, "సెవెన్"],
  [8, "ఎయిట్"],
  [9, "నైన్"],
  [10, "టెన్"],
  [15, "पन्द्रह"],
  [30, "థర్టీ"],
  [50, "ఫిఫ్టీ"],
] as const)
  for (const name of names.split(" ")) numbers.set(name, n);

function number(text: string): number | undefined {
  return /^\d{1,3}$/.test(text) ? Number(text) : numbers.get(text);
}

function clean(raw: string): string {
  return (
    raw
      .normalize("NFC")
      .toLowerCase()
      .replace(/[\u200c\u200d]/gu, "")
      .replace(/\s+/g, " ")
      .replace(/[౦-౯०-९]/gu, (d) => String(d.charCodeAt(0) - (d >= "౦" ? 0x0c66 : 0x0966)))
      .replace(/(\d)\s*,\s*(?=\d)/g, "$1 or ")
      .replace(/(\d)\s*[.:]\s*(?=\d)/g, "$1:")
      .replace(/న్నర(?=కి|కు)/gu, "న్నర ")
      .replace(/([ap])\.\s*m\.?/g, "$1m")
      .replace(/in the (morning|evening|afternoon)\b/g, "$1")
      .replace(/(\d)(?=am|pm|mins?\b|minutes?|కి|కు|గంట|నిమిష|मिनट|बजे)/gu, "$1 ")
      // ASR often keeps the spoken minutes suffix after writing the full clock.
      // A lone "ఐదు నిమిషాలకి" is still an elapsed time, never five o'clock.
      .replace(/(\d{1,2}:\d\d) నిమిషాల(?:కి|కు)(?= |[.,!?।]|$)/gu, "$1 కి")
      .replace(
        /(\d{1,2}) గంటలు? (\d\d?) నిమిషాల(?:కి|కు)(?= |[.,!?।]|$)/gu,
        (_, hour: string, mins: string) => hour + ":" + mins.padStart(2, "0") + " కి",
      )
      .replace(/నిమిషాల(?:కి|కు)(?= |[.,!?।]|$)/gu, "నిమిషాల్లో")
      .replace(/ఇప్పుడు (?=(?:ఫోన్|కాల్) (?:కట్|ఎండ్) )/gu, "")
      .replace(/([a-z])-(?=[a-z])/g, "$1 ")
      // Common Latin-script renderings in a mixed Telugu/English transcript.
      .replace(/\b(?:nimishaalu|nimishalu|nimishaala|nimishala)\b/g, "minutes")
      .replace(/\b(?:tarvata|tarvatha|taruvata|taruvatha)\b/g, "తర్వాత")
      .replace(/\b(?:cheyyandi|cheyyi|cheyi|cheyandi|chey)\b/g, "చేయండి")
      .replace(/\b(?:repu|reypu)\b/g, "రేపు")
      .replace(/\b(?:udayam|udhayam)\b/g, "ఉదయం")
      .replace(/\b(?:sayantram|saayantram)\b/g, "సాయంత్రం")
      .replace(/\bki\b/g, "కి")
      .replace(/\b(?:cheyaku|cheyyaku|cheyakandi|cheyyakandi|vaddu|oddu)\b/g, "వద్దు")
      .replace(/[.,!?？।]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function duration(text: string): number | null {
  if (/^(?:(?:in|after) )?(?:half an hour|half hour|అరగంట(?:లో| తర్వాత| తరువాత)|आधे घंटे (?:बाद|में))$/.test(text)) return 30;
  if (/^(?:in|after) an hour$/.test(text)) return 60;
  if (/^(?:in|after) a minute$/.test(text)) return 1;
  const m =
    /^(?:(?:after|in|మరో|ఇంకో) )?(.+?) (minutes?|mins?|నిమిషా(?:ల|లు|ల్లో|లలో)|నిమిషం|మినిట్స్|మినట్స్|మినిట్ల|మినిట్లలో|मिनट|hours?|గంట(?:లు|ల|లో|ల్లో)?|घंटे)(?: (?:from now|later|తర్వాత|తరువాత|బాద్|के बाद|बाद|में))?$/u.exec(
      text,
    );
  if (!m) return null;
  const amount = number(m[1]!);
  if (!amount || (/^గంట(?:లు)?$/u.test(m[2]!) && !/(తర్వాత|తరువాత)$/u.test(text))) return null;
  const minutes = amount * (/^(hours?|గంట|घंटे)/u.test(m[2]!) ? 60 : 1);
  return minutes <= 1440 ? minutes : null;
}

function hands(text: string): [number, number] | null {
  const literal = /^(\d{1,2}):(\d\d)$/.exec(text);
  if (literal) return [Number(literal[1]), Number(literal[2])];
  const half = /^(?:half past |साढ़े |साढे )(.+)$/u.exec(text) ?? /^(.+?)(?:న్నర| న్నర| నర)$/u.exec(text);
  if (half) return [number(half[1]!) ?? -1, 30];
  const hour = number(text);
  if (hour !== undefined) return [hour, 0];
  // "nine fifty", "eight oh five", "తొమ్మిది యాభై".
  const [first, ...rest] = text.split(" ");
  const h = number(first!);
  const m = number(rest.join(" ").replace(/^(?:oh|zero) /, ""));
  return h !== undefined && m !== undefined ? [h, m] : null;
}

function when(text: string, now: number): number | null {
  const minutes = duration(text);
  if (minutes) return now + minutes * minute;
  const days = /(?:^| )(today|tomorrow|ఈరోజు|ఈ రోజు|రేపు|నేడు|कल|आज)(?= |$)/u;
  const date = days.exec(text)?.[1];
  const tomorrow = date && /^(tomorrow|రేపు|कल)$/u.test(date);
  const period = /(?:^| )(am|pm|morning|evening|afternoon|ఉదయం|మధ్యాహ్నం|సాయంత్రం|రాత్రి|ఏఎం|పీఎం|सुबह|दोपहर|शाम|रात)(?= |$)/u;
  const part = period.exec(text)?.[1];
  const value = text
    .replace(days, " ")
    .replace(period, " ")
    .trim()
    .replace(/^at /, "")
    .replace(/ (?:కి|కు|గంటలకు|గంటలకి|గంటలు|బజే|बजे|o['’]?clock|గంటకి)$/u, "")
    .replace(/\s+/g, " ")
    .trim();
  const time = hands(value);
  if (!time) return null;
  let [hour, mins] = time;
  if (mins > 59 || hour < 0 || hour > 23 || (part && (hour === 0 || hour > 12))) return null;
  if (part) {
    // “రాత్రి రెండు” and “रात दो” are after midnight. Never turn them into 2 PM.
    const night = /^(రాత్రి|रात)$/u.test(part);
    if (night && (hour === 12 || (hour >= 5 && hour < 7))) return null;
    if (/^(evening|సాయంత్రం|शाम)$/u.test(part) && (hour === 12 || hour < 4)) return null;
    if (/^(afternoon|మధ్యాహ్నం|दोपहर)$/u.test(part) && hour >= 6 && hour < 12) return null;
    if (/^(morning|ఉదయం|सुबह)$/u.test(part) && hour === 12) return null;
    const pm = night ? hour >= 7 : /^(pm|evening|afternoon|మధ్యాహ్నం|సాయంత్రం|పీఎం|दोपहर|शाम)$/u.test(part);
    hour = (hour % 12) + (pm ? 12 : 0);
  }
  const at = inIndia(isoDay(now + (tomorrow ? day : 0)), hour + ":" + String(mins).padStart(2, "0"));
  if (!at) return null;
  // With no AM/PM and no day, "at nine" means the next nine on the Indian clock.
  if (!part && hour >= 1 && hour <= 12) {
    if (tomorrow) return null;
    const first = hour === 12 ? at - halfDay : at;
    if (first > now) return first;
    if (first + halfDay > now) return first + halfDay;
    return date ? null : first + day;
  }
  return at > now ? at : date ? null : at + day;
}

const end =
  /(?:^| )(?:hang up|(?:cut|end|disconnect) (?:the |this )?(?:phone|call)|good ?bye|bye|(?:ఫోన్|కాల్) (?:కట్|ఎండ్) (?:చేయి|చెయ్యి|చేయండి|చేసి|చేయ్)|ఫోన్ పెట్టేయి|బై|(?:फोन|फ़ोन|कॉल) (?:को )?(?:काट दो|रख दो|बंद कर दो|काटकर|रखकर)|बाय)(?= |$)/gu;
const polite =
  /(?:^| )(?:ఆహా|సరే|సరేనండి|ఇంకేం అవసరం లేదు|ఇంకేమీ వద్దు|అంతే|ప్లీజ్|please|thank you|thanks|ok(?:ay)?(?: then)?|nothing else|कृपया|ठीक है|धन्यवाद|बस)(?= |$)/gu;
const request =
  /(?:^| )(?:(?:(?:can|could|will|would) you )?(?:call|ring|phone) (?:me(?: back| again)?|back)|(?:ఫోన్|ఫోను|కాల్|call|phone) (?:బ్యాక్ )?(?:చేయి|చెయ్యి|చేయండి|చెయ్యండి|చేయ్|చేయవా|చేయగలవా|చేస్తావా|చేస్తారా|చేయగలరా|cheyi|chey|cheyyi|cheyandi)|(?:फ़ोन|फोन|कॉल|call) (?:करो|करना|कर देना|कर दीजिए|कर दो|कीजिए|करिये|कीजिये))(?= |$)/gu;
const around =
  /(?:^| )(?:మళ్ళీ|మళ్ళి|మళ్లీ|మళ్లి|మరలా|తిరిగి|నాకు|నాకొకసారి|ఒక(?:్క)? ?సారి|malli|naku|naaku|tirigi|మరోసారి|मुझे|फिर से|फिर|वापस|दोबारा)(?= |$)/gu;

/** null leaves a subject, a condition or another task to the ordinary operator.
 * An explicit but unsafe time is handled here without granting a model permission to dial. */
export function phoneTime(
  raw: string,
  now = Date.now(),
  previous?: number,
): { at: number | null; hangUp: boolean } | null {
  const text = clean(raw);
  const hangUp = !!text.match(end);
  const stripped = text.replace(end, " ").replace(polite, " ").replace(around, " ").replace(/\s+/g, " ").trim();
  // Multi-day briefs have their own consent and condition checks.
  if (/\b(?:either way|every (?:day|morning)|daily|for three mornings)\b|ప్రతి రోజు|రోజూ|हर दिन/u.test(stripped))
    return null;
  const hasTime = (part: string) =>
    part.split(" ").some((word) => number(word) !== undefined || /\d/.test(word)) ||
    /(?:^| )(?:half|an hour|a minute|at that time|అరగంట(?:లో)?|అదే సమయానికి|आधे घंटे|उसी समय)(?= |$)/u.test(part);
  if (
    /(?:^| )(?:call|ring|phone|కాల్|ఫోన్|फोन|फ़ोन|कॉल)(?= |$)/u.test(stripped) &&
    hasTime(stripped) &&
    /(?:^| )(?:don['’]?t|not|never|maybe|perhaps|possibly|between|or|either|might|around|చేయకండి|చెయ్యకండి|చేయకు|చెయ్యకు|చేయొద్దు|చెయ్యొద్దు|చేయవద్దు|వద్దు|లేదా|బహుశా|मत|नहीं|शायद|या)(?= |$)/u.test(
      stripped,
    )
  )
    return { at: null, hangUp: false };
  const requests = stripped.match(request);
  if (!requests) return null;
  // Repeating the verb around one time is common. Never merge separate
  // requests such as "call me at 5, call me 6" into an invented 5:06.
  if (requests.length > 1 && stripped.split(request).filter(hasTime).length > 1) return { at: null, hangUp: false };
  if (requests.length > 2) return null;
  const remaining = stripped.replace(request, " ").trim().replace(/\s+/g, " ");
  const time = hangUp ? remaining.replace(/^and (?:then )?| and$/g, "") : remaining;
  if (!time || /^(?:no )?(?:do not|don['’]?t|never|no)$/u.test(time)) return null;
  if (/^(at that time|అదే సమయానికి|उसी समय)$/u.test(time))
    return { at: previous && previous > now ? previous : null, hangUp };
  const at = when(time, now);
  if (at !== null) return { at, hangUp };
  // Unknown words might be the subject of a reminder. Never strip them out to find a time.
  if (
    !time
      .split(" ")
      .every(
        (word) =>
          number(word) !== undefined ||
          /^[\d:]+$/.test(word) ||
          /^(at|after|in|am|pm|morning|evening|afternoon|half|past|today|tomorrow|minutes?|mins?|hours?|o['’]?clock|or|and|maybe|around|not|no|do|don['’]?t|రేపు|ఈరోజు|తర్వాత|తరువాత|గంటలకు|గంటలు|గంట|కి|కు|నిమిషాల|నిమిషాల్లో|లేదా|వద్దు|బహుశా|ఉదయం|మధ్యాహ్నం|సాయంత్రం|రాత్రి|ఏఎం|పీఎం|सुबह|दोपहर|शाम|रात|मिनट|बाद|बजे|कल|आज|या|शायद|मत|नहीं)$/u.test(
            word,
          ),
      )
  )
    return null;
  return { at: null, hangUp: false };
}

/** A scheduled conversation has no subject, no web task and no follow-up question. */
export function callbackOpening(language: string) {
  if (language === "te") return "మీరు అడిగిన సమయానికి కాల్ చేస్తున్నాను. ఏం సహాయం కావాలి?";
  if (language === "hi") return "आपके कहे समय पर कॉल कर रही हूँ। क्या मदद करूँ?";
  return "I’m calling back as you requested. How can I help?";
}

export async function savePhoneTime(
  request: NonNullable<ReturnType<typeof phoneTime>>,
  keeper: Keeper,
  owner: Owner,
  language: string,
) {
  const { at } = request;
  const say = (en: string, te: string, hi: string) => (language === "te" ? te : language === "hi" ? hi : en);
  if (!at || at <= Date.now())
    return {
      saved: false,
      text: say(
        "No call scheduled. Please say one time with AM or PM, or how many minutes from now.",
        "కాల్ పెట్టలేదు. ఉదయమా సాయంత్రమా, ఎన్ని గంటలకు లేదా ఎన్ని నిమిషాల తర్వాత కాల్ చేయాలో చెప్పండి.",
        "कॉल तय नहीं हुई। सुबह या शाम का एक समय बताइए, या कितने मिनट बाद कॉल करूँ?",
      ),
    };
  // Replayed tools and a goodbye that repeats the request must not move the first time.
  const existing = keeper.of(owner).find(
    (watch) =>
      watch.kind === "reminder" &&
      watch.state === "waiting" &&
      watch.about === CALLBACK_ONLY &&
      !watch.pausedUntil &&
      // Reading back an elapsed callback as the announced clock minute
      // must not reserve a second call. Adjacent explicit minutes stay distinct.
      (Math.floor(watch.nextAt / minute) === Math.floor(at / minute) ||
        (at % minute !== 0 && Math.abs(watch.nextAt - at) < 30_000)),
  );
  const callback =
    existing ??
    keeper.add({
      kind: "reminder",
      about: CALLBACK_ONLY,
      owner,
      language,
      nextAt: at,
      // A busy phone may free up shortly. Never dial hours after the requested time.
      deadline: at + 5 * minute,
    });
  if (!callback || !(await keeper.flush()) || !keeper.of(owner).some((w) => w.id === callback.id)) {
    if (callback && !existing) keeper.cancel(callback.id, owner);
    return {
      saved: false,
      text: say(
        "I couldn’t confirm your callback. Please check your scheduled calls.",
        "కాల్ నిర్ధారించలేకపోయాను. మీ కాల్స్ జాబితా చూడండి.",
        "कॉल की पुष्टि नहीं हो सकी। कृपया अपनी कॉल सूची जाँचें।",
      ),
    };
  }
  const today = isoDay(callback.nextAt) === isoDay();
  const time = hourOf(callback.nextAt);
  const hour = new Date(callback.nextAt + 5.5 * 3_600_000).getUTCHours();
  const part =
    hour < 5 || hour >= 19
      ? ["రాత్రి", "रात"]
      : hour < 12
        ? ["ఉదయం", "सुबह"]
        : hour < 16
          ? ["మధ్యాహ్నం", "दोपहर"]
          : ["సాయంత్రం", "शाम"];
  const clock = time.split(" ")[0];
  return {
    saved: true,
    text: say(
      `${existing ? "Already scheduled." : "Scheduled."} I’ll call once ${today ? "today" : "tomorrow"} at ${time} IST.`,
      `${existing ? "ఇప్పటికే పెట్టాను. " : ""}${today ? "ఈరోజు" : "రేపు"} ${part[0]} ${clock}కి ఒక్కసారి కాల్ చేస్తాను.`,
      `${existing ? "पहले से तय है। " : ""}${today ? "आज" : "कल"} ${part[1]} ${clock} पर एक बार कॉल करूँगी।`,
    ),
  };
}
