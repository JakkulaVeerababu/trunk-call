import type { Keeper, Owner } from "../watch.ts";
import { inIndia, isoDay } from "../when.ts";
import { schemeLabels, schemeSubject } from "./schemes.ts";

const dayMs = 86_400_000;
const intent = /\b(?:remind me|set (?:a |the )?reminder)\b|याद दिला|रिमाइंडर|గుర్తు ?(?:చే|చె|పె)|రిమైండర్/iu;
const hours = [
  "one two three four five six seven eight nine ten eleven twelve",
  "एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह",
  "ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది తొమ్మిది పది పదకొండు పన్నెండు",
].flatMap((row) => row.split(" ").map((word, i) => [word, String(i + 1)] as const));
const hourWords = new Map(hours);

function normalize(words: string): string {
  return words
    .normalize("NFC")
    .toLowerCase()
    .replace(/[\u200c\u200d]/gu, "")
    .replace(/[౦-౯०-९]/gu, (d) => String(d.charCodeAt(0) - (d >= "౦" ? 0x0c66 : 0x0966)))
    .replace(/(पीएम|పీఎం)[-‐‑](?=किसान|కిసాన్)/gu, "$1 ")
    .replace(/గుర్తు(?=చే|చె)/gu, "గుర్తు ")
    .replace(/(\d{1,2}(?::\d\d)?) in the (morning|evening)\b/gu, "$2 $1")
    .replace(/([ap])\.\s*m\./gu, "$1m")
    .replace(/[,?!।]/gu, " ")
    .replace(/\.$/u, "")
    .trim()
    .split(/\s+/u)
    .map((word) => hourWords.get(word) ?? word)
    .join(" ");
}

interface Timing {
  date?: string;
  time?: string;
}
type Scheme = (typeof schemeLabels)[keyof typeof schemeLabels];
type Action = "submit" | "fill" | "check";
interface Draft extends Timing {
  name: Scheme;
  action: Action;
  expires: number;
}

const labels = {
  "PM-KISAN": { hi: "पीएम किसान", te: "పీఎం కిసాన్" },
  PMFBY: { hi: "फसल बीमा", te: "పంట బీమా" },
  Ujjwala: { hi: "उज्ज्वला", te: "ఉజ్వల" },
} as const;

function task(name: Scheme, action: Action) {
  const { hi, te } = labels[name];
  if (action === "submit")
    return { en: "submit the " + name + " form", hi: hi + " का फॉर्म जमा करने", te: te + " ఫారం సమర్పించమని" };
  if (action === "fill")
    return { en: "fill out the " + name + " form", hi: hi + " का फॉर्म भरने", te: te + " ఫారం నింపమని" };
  return { en: "check " + name, hi: hi + " की जाँच करने", te: te + " చూడమని" };
}

// Key by the complete scheduler description. Never match an arbitrary private
// reminder because it happens to mention a scheme, or translate caller text.
const known = new Map<string, ReturnType<typeof task>>();
for (const name of Object.values(schemeLabels)) {
  for (const action of ["submit", "fill", "check"] as const) {
    const words = task(name, action);
    known.set(words.en, words);
  }
}

/** Only the reminder itself. The scheduler decides whether to offer a follow-up. */
export function schemeReminderMessage(about: string, language: string): string | undefined {
  const words = known.get(about);
  if (!words) return;
  if (language === "te") return "మీరు అడిగినట్లు " + words.te + " గుర్తు చేస్తున్నాను.";
  if (language === "hi") return "आपने " + words.hi + " की याद दिलाने को कहा था।";
  if (language === "en") return "You asked me to remind you to " + words.en + ".";
}

/** Strip at most one day and one clock. Leftover words must still match a
 * complete request, so a second time, a condition or a negation cannot dial. */
function timing(text: string, now: number) {
  const when: Timing = {};
  let invalid = false;
  const rest = text
    .replace(/(?:^|\s)(today|tomorrow|రేపు|ఈరోజు|ఈ రోజు|నేడు|आज|कल)(?=\s|$)/u, (_, day) => {
      when.date = isoDay(now + (/^(tomorrow|రేపు|कल)$/u.test(day) ? dayMs : 0));
      return " ";
    })
    .replace(
      /(?:^|\s)(?:at\s+)?(?:(morning|evening|ఉదయం|సాయంత్రం|सुबह|शाम)\s+)?(?:at\s+)?(\d{1,2})(?::(\d\d))?\s*(am|pm|గంట(?:లకు|లకి|లు|కు|కి)|बजे|కి|కు)?(?=\s|$)/u,
      (_, part, hh, mm, suffix) => {
        const hour = Number(hh);
        const period = part ? (/^(morning|ఉదయం|सुबह)$/u.test(part) ? "am" : "pm") : undefined;
        const meridian = suffix === "am" || suffix === "pm" ? suffix : undefined;
        const mode = period ?? meridian;
        if (
          Number(mm ?? 0) > 59 ||
          (period && meridian && period !== meridian) ||
          (mode ? hour < 1 || hour > 12 : !mm || hour > 23 || (hour >= 1 && hour <= 12))
        ) {
          invalid = true;
        } else {
          const h = mode ? (hour % 12) + (mode === "pm" ? 12 : 0) : hour;
          when.time = String(h).padStart(2, "0") + ":" + (mm ?? "00");
        }
        return " ";
      },
    );
  // A daypart by itself still needs a clock. Never choose a default hour.
  const remaining =
    !when.time && !invalid ? rest.replace(/(?:^|\s)(?:morning|evening|ఉదయం|సాయంత్రం|सुबह|शाम)(?=\s|$)/u, " ") : rest;
  return { ...when, invalid, rest: remaining.trim().replace(/\s+/gu, " ") };
}

/** Use the same strict, complete day and time rules for changing a reminder. */
export function reminderTime(text: string, now: number): number | null {
  const parsed = timing(normalize(text), now);
  return parsed.date && parsed.time && !parsed.invalid && !parsed.rest ? inIndia(parsed.date, parsed.time) : null;
}

function subject(text: string): Draft["action"] | undefined {
  // Only explicit requests to remind the caller. Never interpret an application
  // request, personal identifier or a request to contact someone else as consent.
  const action = text
    .replace(
      /^(?:please )?(?:(?:can|could|would) you )?(?:remind me|set (?:a |the )?reminder(?: for me)?) (?:to |about |for )?/u,
      "",
    )
    .replace(/^(?:कृपया |मुझे |मेरा |मेरे |अपना |నాకు |నా |దయచేసి )+/u, "")
    .replace(/^याद दिला(?:ना|ओ|इए| देना) कि (?:मुझे )?/u, "")
    .replace(
      / (?:की |के लिए |का |को )?(?:मुझे )?(?:याद दिला(?:ना|ओ|एं|एँ|इए| देना| देना जी| दीजिए)|रिमाइंडर (?:लगाओ|लगाना|सेट करो))$/u,
      "",
    )
    .replace(/ (?:నాకు )?(?:గుర్తు (?:చేయి|చెయ్యి|చేయండి|చెయ్యండి|చేయవా|చేయ్)|రిమైండర్ (?:పెట్టు|పెట్టండి))$/u, "")
    .replace(/ please$/u, "");
  if (text === action) return;
  if (
    /^fill(?: out| in)? (?:my |the )?@ (?:application )?form$/u.test(action) ||
    /^@ (?:का )?(?:फॉर्म|फार्म|फ़ॉर्म|आवेदन)(?: को)? भरने$/u.test(action) ||
    /^@ (?:ఫా(?:రం|రమ్|మ్)|దరఖాస్తు)(?:ను|ని)? నింప(?:మని|ాలని|డానికి)$/u.test(action)
  )
    return "fill";
  if (
    /^(?:(?:submit|file|send in) (?:my |the )?@ (?:form|application(?: form)?)|apply for @)$/u.test(action) ||
    /^@ (?:का |के लिए )?(?:फॉर्म|फार्म|फ़ॉर्म|आवेदन)(?: को)? जमा कर(?:ने|ना)(?: है)?$/u.test(action) ||
    /^@ (?:ఫా(?:రం|రమ్|మ్)|దరఖాస్తు)(?:ను|ని)? (?:(?:సమర్పించ|ఇవ్వ|అందించ|అందజేయ|అప్పగించ)(?:మని|డానికి|ాలని)|(?:సమర్పించ|అందించ|ఇచ్చ)ేందుకు|(?:సబ్మిట్|సబ్మిటు|submit|దాఖలు) (?:చేయ|చెయ్య)(?:మని|ాలని|డానికి)|పెట్టమని)$/u.test(
      action,
    )
  )
    return "submit";
  if (/^(?:(?:my |the )?@(?: form| application| का फॉर्म| आवेदन| ఫారం)?|check (?:my )?@(?: status)?)$/u.test(action))
    return "check";
}

// The scheme has been replaced by a single @. Commands must consume the whole
// utterance, so a negation, second scheme or extra condition cannot mutate data.
function management(masked: string): "cancel" | "complete" | undefined {
  const line = masked
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/^(?:please|कृपया|దయచేసి) /u, "")
    .replace(/ please$/u, "");
  if (
    /^(?:cancel|remove|stop) (?:my |the )?(?:reminder (?:for|about) @|@(?: form| application)? reminder)$/u.test(
      line,
    ) ||
    /^(?:मेरा |मेरे )?@ (?:का |के )?रिमाइंडर (?:रद्द|बंद|कैंसिल) (?:करो|करना|कर दीजिए|कर दें|कर दो)$/u.test(line) ||
    /^(?:నా )?@ (?:ఫారం )?రిమైండర్(?:ను|ని)? (?:రద్దు|క్యాన్సిల్) (?:చేయి|చేయండి|చెయ్యండి)$/u.test(line)
  )
    return "cancel";
  if (
    /^(?:i (?:have )?(?:finished|completed|submitted) (?:my |the )?@ (?:form|application)(?: mark (?:it|that|the reminder) (?:as )?(?:done|complete|completed))?|mark (?:my |the )?@ (?:form|reminder|application) (?:as )?(?:done|complete|completed))$/u.test(
      line,
    ) ||
    /^(?:मेरा |मैंने )?@ (?:का )?(?:फॉर्म|फार्म|फ़ॉर्म|आवेदन) (?:पूरा हो गया|पूरा कर दिया|जमा कर दिया)(?: है)?$/u.test(line) ||
    /^(?:నా |నేను )?@ (?:ఫారం|ఫారమ్|ఫామ్|దరఖాస్తు)(?:ని|ను)? (?:పూర్తయింది|పూర్తి చేశాను|సమర్పించాను|ఇచ్చాను|అయిపోయింది)$/u.test(line)
  )
    return "complete";
}

/** A draft lives only in this call. A single standalone time can complete it.
 * Abandon it on a new topic, expiry, refusal, or a stop command. */
export class SchemeReminders {
  private draft?: Draft;
  clear(): void {
    this.draft = undefined;
  }

  reply(
    words: string,
    language: string,
    keeper?: Keeper,
    owner?: Owner,
    now = Date.now(),
    deliveryId?: string,
  ): string | null {
    const previous = this.draft;
    this.clear();
    if (language !== "en" && language !== "hi" && language !== "te") return null;
    const local = (en: string, hi: string, te: string) => (language === "hi" ? hi : language === "te" ? te : en);
    const line = normalize(words);
    const scheme = schemeSubject(line);
    const change = scheme && management(scheme.masked);
    const mentionsChange =
      /(?:\b(?:cancel|stop|mark|finished|done)\b|रद्द|कैंसिल|रिमाइंडर बंद|రద్దు|క్యాన్సిల్|పూర్తయింది)/u.test(line) &&
      /(?:reminder|form|రిమైండర్|ఫారం|रिमाइंडर|फॉर्म)/u.test(line);
    if (scheme && (change || mentionsChange)) {
      if (!change || /[?？]/u.test(words))
        return local(
          "Nothing changed. Say which reminder to cancel or mark done.",
          "कोई बदलाव नहीं हुआ। रिमाइंडर का नाम और काम बताइए।",
          "ఏ మార్పూ చేయలేదు. ఏ రిమైండర్ మార్చాలో స్పష్టంగా చెప్పండి.",
        );
      if (!keeper || !owner || owner.id === "unknown")
        return local(
          "I can’t change reminders on this line.",
          "इस कॉल पर रिमाइंडर नहीं बदल सकती।",
          "ఈ కాల్‌లో రిమైండర్ మార్చలేను.",
        );
      const descriptions = new Set(
        (["submit", "fill", "check"] as const).map((action) => task(scheme.name, action).en),
      );
      const result = keeper.changeNamedReminder(owner, (about) => descriptions.has(about), change, deliveryId);
      const label = labels[scheme.name];
      if (result === "ambiguous")
        return local(
          "More than one matching reminder. Nothing changed. Please choose a specific task.",
          "एक से अधिक रिमाइंडर मिले। कोई बदलाव नहीं हुआ। एक काम चुनें।",
          "ఒకటి కంటే ఎక్కువ రిమైండర్లు ఉన్నాయి. ఏదీ మార్చలేదు. ఒకటి ఎంచుకోండి.",
        );
      if (result === "missing")
        return local(
          "No matching reminder found. Nothing changed.",
          "ऐसा कोई रिमाइंडर नहीं मिला। कोई बदलाव नहीं हुआ।",
          "అలాంటి రిమైండర్ లేదు. ఏదీ మార్చలేదు.",
        );
      return result === "cancelled"
        ? local(
            "Cancelled your " + scheme.name + " reminder.",
            label.hi + " का रिमाइंडर रद्द कर दिया।",
            label.te + " రిమైండర్ రద్దు చేశాను.",
          )
        : local(
            "Marked your " + scheme.name + " reminder complete.",
            label.hi + " का काम पूरा दर्ज कर दिया।",
            label.te + " పని పూర్తయినట్లు నమోదు చేశాను.",
          );
    }
    const request = intent.test(line) && scheme;
    if (!request && !previous) return null;
    const parsed = timing(request ? request.masked : line.replace(/^(?:please |हाँ |అవును )| please$/gu, ""), now);
    const example = request ? request.name : previous!.name;
    const retry = local(
      `No new reminder was set. Try “Remind me tomorrow at 9 AM to submit my ${example} form”, without personal details.`,
      `नया रिमाइंडर नहीं लगा। निजी जानकारी के बिना कहें “कल सुबह 9 बजे ${labels[example].hi} का फॉर्म जमा करने की याद दिलाना।”`,
      `కొత్త రిమైండర్ పెట్టలేదు. వ్యక్తిగత వివరాలు లేకుండా “రేపు ఉదయం 9 గంటలకు ${labels[example].te} ఫారం సమర్పించమని గుర్తు చేయి” అని చెప్పండి.`,
    );
    let draft: Draft;
    if (request) {
      const action = subject(parsed.rest);
      if (!action) return retry;
      draft = { name: request.name, action, date: parsed.date, time: parsed.time, expires: now + 60_000 };
    } else {
      if (
        /^(?:no|no thanks|not yet|cancel|never mind|nevermind|don't|do not|नहीं|अभी नहीं|रद्द करो|వద్దు|లేదు|ఇంకా కాలేదు|ఇంకా లేదు|రద్దు చేయి)$/u.test(
          line,
        )
      )
        return local("No new reminder was set.", "नया रिमाइंडर नहीं लगा।", "కొత్త రిమైండర్ పెట్టలేదు.");
      if (parsed.rest) {
        if (parsed.time || parsed.invalid || /(?:\p{N}[\s.-]*){6}|^(?:yes|yeah|okay|ok|हाँ|అవును)$/u.test(line))
          return retry;
        return null; // Ordinary questions still go through the normal routes.
      }
      if (!previous || now >= previous.expires || (!parsed.date && !parsed.time && !parsed.invalid)) return retry;
      draft = { ...previous, date: parsed.date ?? previous.date, time: parsed.time ?? previous.time };
    }
    if (!keeper || !owner || owner.id === "unknown")
      return local("I can’t save reminders on this line.", "इस कॉल पर रिमाइंडर नहीं लगा सकती।", "ఈ కాల్‌లో రిమైండర్ పెట్టలేను.");
    if (!draft.date || !draft.time || parsed.invalid) {
      if (parsed.invalid) draft.time = undefined;
      this.draft = draft;
      return draft.date
        ? local(
            "What time in India? Please include AM or PM, for example 9 AM.",
            "कितने बजे? जैसे सुबह 9 बजे।",
            "ఎన్ని గంటలకు? ఉదాహరణకు ఉదయం 9 గంటలు.",
          )
        : local(
            "Which day and time in India? For example, tomorrow at 9 AM.",
            "किस दिन और कितने बजे? जैसे कल सुबह 9 बजे।",
            "ఏ రోజు, ఎన్ని గంటలకు? ఉదాహరణకు రేపు ఉదయం 9 గంటలు.",
          );
    }
    const at = inIndia(draft.date, draft.time);
    if (!at || at <= now) return retry;
    const { name, action } = draft;
    const { en: about, hi, te } = task(name, action);
    if (keeper.of(owner).some((w) => w.kind === "reminder" && w.about === about && w.nextAt === at))
      return local("That reminder is already scheduled.", "यह रिमाइंडर पहले से लगा है।", "ఈ రిమైండర్ ఇప్పటికే ఉంది.");
    const saved = keeper.add({ owner, language, about, kind: "reminder", nextAt: at, endsAt: at + 2 * dayMs });
    if (!saved)
      return local(
        "No reminder saved. Check your task limit.",
        "रिमाइंडर नहीं लगा। अपनी कार्य सीमा जाँचें।",
        "రిమైండర్ పెట్టలేదు. మీ పనుల పరిమితిని చూడండి.",
      );
    const date = new Date(at).toLocaleString(language + "-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "long",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
    return local(
      "I’ll remind you on " + date + " IST to " + about + ".",
      date + " " + hi + " की याद दिलाऊँगी।",
      date + " " + te + " గుర్తు చేస్తాను.",
    );
  }
}
