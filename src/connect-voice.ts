import { phoneTime } from "./phone-time.ts";
import { inIndia, isoDay } from "./when.ts";

export type Lang = "en" | "te" | "hi";
export type Condition =
  | { kind: "train"; train: string; station: string; minutes: number; originDay?: string }
  | { kind: "rain"; place: string; day: string };
export type Draft = {
  contacts: string[];
  text: string;
  at: number;
  until: number;
  condition?: Condition;
  retryMinutes?: number;
  reply: boolean;
  language?: Lang;
};

const minute = 60_000;
const day = 1440 * minute;
const clean = (words: string) => words.normalize("NFC").replace(/\s+/gu, " ").trim();
const trim = (words: string) => words.replace(/^[ ,.!।]+|[ ,.!।]+$/gu, "");
const digits = (s: string) => s.replace(/[౦-౯०-९]/gu, (d) => String(d.charCodeAt(0) - (d >= "౦" ? 0x0c66 : 0x0966)));
const label = (s: string) =>
  trim(s)
    .replace(/^(?:my|our|నా|మా|मेरी|मेरे|मेरा|na|naa|maa|meri|mere) /iu, "")
    .replace(/ (?:కి|కు|को|ki|ku|ko)$|(?<=[\p{Script=Telugu}])(?:కి|కు)$/iu, "")
    .replace(/^(amma|nanna)(?:ki|ku)$/i, "$1");

export function aliasKey(name: string): string {
  const key = label(clean(name)).toLowerCase();
  if (/^(?:mom|mum|mommy|mummy|mother|amma|ammi|maa|ma|అమ్మ|మమ్మీ|మదర్|माँ|मां|मम्मी|अम्मा|माता जी|माताजी)$/u.test(key))
    return "mom";
  if (/^(?:dad|daddy|father|papa|nanna|naanna|నాన్న|డాడీ|ఫాదర్|पिता|पापा|डैडी|पिताजी|पिता जी)$/u.test(key)) return "dad";
  return key;
}

type Options = Partial<Pick<Draft, "language" | "retryMinutes" | "reply">>;
const languageNames = [
  ["en", /^(?:english|ఇంగ్లీష్|ఆంగ్లం|अंग्रेज़ी|अंग्रेजी|इंग्लिश)$/iu],
  ["hi", /^(?:hindi|హిందీ|హింది|हिन्दी|हिंदी)$/iu],
  ["te", /^(?:telugu|తెలుగు|तेलुगु|तेलुगू)$/iu],
] as const;

function languageOf(name: string) {
  return languageNames.find(([, pattern]) => pattern.test(name))?.[0];
}

// Match complete instructions, never words inside a quoted message.
const languageInstruction =
  /^(?:(?:(?:speak|talk|say it)(?: to (?:her|him|them))? )?in (.+)|(.+?)(?:లో| में| lo| mein) (?:మాట్లాడు|మాట్లాడండి|చెప్పు|बात करो|बोलना|बोलो|matladu|bolo))$/iu;
const replyInstruction =
  /^(?:(?:let me know|tell me|report back(?: to me)?(?: with)?) (?:what (?:she|he|they) (?:say|says|said|reply|replies)|(?:their|her|his|the) (?:reply|response|answer))|(?:get|ask for|request|send me|call me back with) (?:a|her|his|their|the) (?:reply|response|answer)|(?:వాళ్లు|వాళ్ళు|ఆమె|అతను|తను) ఏమ(?:న్నారో|న్నదో|ందో|ంటారో|ంటుందో|న్నాడో) నాకు చెప్పు|(?:జవాబు|సమాధానం|రిప్లై) నాకు చెప్పు|(?:वो|वे|वह) क्या (?:कहते हैं|कहती हैं|कहती है|कहे|बोले) मुझे बताना|(?:उनका|उसका) जवाब मुझे (?:बताना|बताओ))$/iu;
const retryInstruction =
  /^(?:if (?:no answer|(?:she|he|they) (?:doesn['’]?t|don['’]?t|does not|do not) (?:answer|pick up)),? )?(?:retry|try again|try once|call again|try)(?: once| again)? (?:after|in) (.+?) (?:minutes?|mins?)$|^(?:ఎత్తకపోతే |ఫోన్ ఎత్తకపోతే |जवाब न मिले तो )?(.+?) (?:నిమిషాల (?:తర్వాత|తరువాత) (?:మళ్లీ|మళ్ళీ) కాల్ (?:చేయి|చెయ్యి)|मिनट (?:के )?बाद (?:फिर|दोबारा) कॉल (?:करो|करना))$/iu;

function option(s: string): Options | null {
  if (replyInstruction.test(s)) return { reply: true };
  const spoken = languageInstruction.exec(s);
  if (spoken) {
    const language = languageOf(spoken[1] ?? spoken[2]!);
    if (language) return { language };
  }
  const retry = retryInstruction.exec(s);
  if (!retry) return null;
  const elapsed = phoneTime("call me in " + (retry[1] ?? retry[2]) + " minutes", 0)?.at;
  return elapsed && elapsed >= 5 * minute && elapsed <= 60 * minute ? { retryMinutes: elapsed / minute } : null;
}

function instructions(raw: string) {
  let body = trim(raw);
  const options: Options = {};
  const boundary = /(?:^|[,.!।] +| (?:and|మరియు|और) )/giu;
  for (let i = 0; i < 3; i++) {
    const tail = [...body.matchAll(boundary)].find((match) => {
      const setting = option(body.slice(match.index + match[0].length).replace(/^please /i, ""));
      if (!setting || Object.keys(setting).some((k) => k in options)) return false;
      Object.assign(options, setting);
      return true;
    });
    if (!tail) break;
    body = trim(body.slice(0, tail.index));
  }
  return { body, options };
}

export function parseOptions(words: string): Options | null {
  if (!words || words.length > 300) return null;
  const { body, options } = instructions(clean(words));
  return !body && Object.keys(options).length ? options : null;
}

// Work only on the scheduling clause. The arrival time in “tell her I'll be there at seven” is message content.
function scheduled(raw: string, now: number, forecastDay?: string) {
  let time = digits(trim(raw))
    .toLowerCase()
    .replace(/\b(?:kal|repu)\b/gu, "tomorrow")
    .replace(/\bsubah\b/g, "morning")
    .replace(/\bshaam\b/g, "evening")
    .replace(/\bbaje\b/g, "बजे")
    .replace(/ఎల్లుండి|परसों/gu, "day after tomorrow");
  if (!time || /^(?:now|right now|ఇప్పుడు|అప్పుడే|अभी)$/u.test(time)) return { at: now, until: now + day };
  const before = /^(?:.* )?(?:before|by) |(?:లోపు|లోగా|तक|से पहले)$/u.test(time);
  time = time
    .replace(/\b(?:before|by)\b/u, "at")
    .replace(/(?:గంటల ?)?(?:లోపు|లోగా)$| (?:तक|से पहले)$/u, "")
    .trim();
  if (!time) return null;
  const date = /(?:^| )(?:on )?(\d{4}-\d\d-\d\d|day after tomorrow|in [1-7] days?)(?= |$)/u.exec(time);
  let base = now;
  if (date || (before && forecastDay && !/(?:today|tomorrow|ఈరోజు|ఈ రోజు|రేపు|कल|आज)/u.test(time))) {
    const d = date?.[1] ?? forecastDay!;
    const iso =
      d === "day after tomorrow" ? isoDay(now + 2 * day) : d.startsWith("in ") ? isoDay(now + Number(d[3]) * day) : d;
    const midnight = inIndia(iso, "00:00");
    if (!midnight) return null;
    base = midnight - day;
    time = "tomorrow " + time.replace(date?.[0] ?? "", " ").trim();
  }
  // Unlike a callback to oneself, do not guess AM or PM when ringing another person.
  if (
    !/(?:\b(?:morning|afternoon|evening|hours?|minutes?|mins?)\b|[ap]\.? *m\.?$|\b(?:0\d|1[3-9]|2[0-3]):\d\d\b|ఉదయం|సాయంత్రం|మధ్యాహ్నం|రాత్రి|నిమిష|తర్వాత|తరువాత|ఏఎం|పీఎం|सुबह|दोपहर|शाम|रात|मिनट|घंटे)/iu.test(
      time.replace(/ (?:today|tomorrow)$/u, ""),
    )
  )
    return null;
  const target = phoneTime("call me " + time, base)?.at;
  if (!target || target <= now || target > now + 7 * day) return null;
  return before ? { at: now, until: target } : { at: target, until: target + day };
}

const placeName = /^[\p{L}\p{M}][\p{L}\p{M}\u200c\u200d .'-]{0,59}$/u;
function calendar(date: string, now: number) {
  if (/^\d{4}-\d\d-\d\d$/u.test(date)) return inIndia(date, "00:00") ? date : null;
  if (/^(?:tomorrow|రేపు|कल)$/iu.test(date)) return isoDay(now + day);
  if (/^(?:yesterday|నిన్న)$/iu.test(date)) return isoDay(now - day);
  return isoDay(now);
}

// Blank locations are deliberate. The caller must identify the destination or forecast area.
function conditional(words: string, now: number): { condition?: Condition; body: string } | null {
  const rain =
    /^if (?:it rains|there is rain)(?: (today|tomorrow))?(?: (?:in|at) (.+?))?(?: (today|tomorrow))?(?:, *| +(?=call |inform |notify |tell |remind ))(.+)$/iu.exec(
      words,
    );
  const localRain =
    /^(?:अगर |यदि )?(?:(రేపు|ఈ రోజు|ఈరోజు|आज|कल) )?(?:(.+?)(?:[\u200c ]?లో| में) )?(?:వర్షం (?:వస్తే|పడితే)|बारिश (?:हो|हुई|होगी) तो)[ ,]+(.+)$/u.exec(
      words,
    );
  if (rain || localRain) {
    const place = rain?.[2] ?? localRain?.[2] ?? "";
    if ((rain?.[1] && rain[3]) || (place && (!placeName.test(place) || /\b(?:and|or|today|tomorrow)\b/iu.test(place))))
      return null;
    return {
      condition: { kind: "rain", place, day: calendar(rain?.[1] ?? rain?.[3] ?? localRain?.[1] ?? "", now)! },
      body: rain?.[4] ?? localRain![3]!,
    };
  }
  const train =
    /^(?:check (?:whether|if) (?:the )?(.+?) is (?:running )?late[., ]+if it|if (?:the )?(.+?)) is (?:delayed by |running )?(?:more than|over) (.+?) (?:minutes?|mins?)(?: (?:late|delayed))?(?: at (.+?))?(?:, *| +(?=call |inform |notify |tell ))(.+)$/iu.exec(
      words,
    );
  const localTrain =
    /^(?:अगर |यदि )?((?:(?:రైలు|ट्रेन) )?[\d౦-౯०-९]{5})(?: (.+?)(?:[\u200c ]?లో| पर))? ([^ ,]+) (?:నిమిషాల(?: కంటే|కంటే) ఎక్కువ (?:ఆలస్యమైతే|లేట్ అయితే)|मिनट से (?:ज़्यादा|ज्यादा|अधिक) (?:लेट हो|देर हो) तो)[ ,]+(.+)$/u.exec(
      words,
    );
  if (!train && !localTrain) return { body: words };
  const raw = digits(train?.[1] ?? train?.[2] ?? localTrain![1]!);
  const delay = train?.[3] ?? localTrain![3]!;
  const elapsed = phoneTime("call me in " + delay + " minutes", 0)?.at;
  const origin = / (?:leaving |from |on )?(today|yesterday|tomorrow|నిన్న|రేపు|आज|कल|\d{4}-\d\d-\d\d)$/iu.exec(raw);
  const originDay = calendar(origin?.[1] ?? "", now);
  const [name, location] = raw.replace(origin?.[0] ?? "", "").split(/ at /iu);
  const station = train?.[4] ?? localTrain?.[2] ?? location ?? "";
  const id = name!.replace(/^(?:train(?: number)?|రైలు|ट्रेन) /iu, "");
  if (
    !originDay ||
    !elapsed ||
    (location && train?.[4]) ||
    (station && !placeName.test(station)) ||
    !(/^\d{5}$/.test(id) || placeName.test(id))
  )
    return null;
  return {
    condition: { kind: "train", train: id, originDay, station, minutes: elapsed / minute },
    body: train?.[5] ?? localTrain![4]!,
  };
}

type Request = { head: string; prefix?: string; message: string };

function request(words: string): Request | null {
  // With the verb at the end, the dative marks the recipient rather than a time.
  const nativeCall =
    /^(.+?) (?:కాల్|ఫోన్|call|phone|कॉल|फ़ोन|फोन) (?:చేసి|చేయి|చెయ్యి|చేయండి|chesi|cheyyi|करके|कर के|करो|करना|karke|karo)(?: (.+))?$/iu.exec(
      words,
    );
  const direct =
    /^(.+?(?:కి|కు| को| ki| ko| ku)) (.*(?:చెప్పు|చెప్పండి|తెలియజేయి|cheppu)|(?:బతావో|बता दो|बताओ|बताना|बता देना|batao|batana|बताएं|कहो)(?: .+)?)$/iu.exec(
      words,
    );
  if (nativeCall || direct) {
    const [_, head, tail] = (nativeCall ?? direct)!;
    const message = (tail ?? "")
      .replace(
        /^(?:और |and )?(?:उन्हें |उसे )?(?:बता दो|बताओ|बताना|बता देना|batao|batana|बताएं|कहो|tell (?:her|him|them))(?: कि| ki| that)?(?: |$)/iu,
        "",
      )
      .replace(/(?:^|(?: అని| ani)? )(?:చెప్పు|చెప్పండి|తెలియజేయి|cheppu|గుర్తు చేయి|గుర్తు చెయ్యి)$/iu, "")
      .replace(/ానని$/u, "ాను");
    return { head: head!, message };
  }
  const wish = /^wish (.+?) (?:a )?(happy birthday)(?: (.+))?$/i.exec(words);
  if (wish) return { head: wish[1]!, message: wish[2]!, prefix: wish[3] };
  const verb =
    /^(?:(.+?) +)??(call|ring|phone|message|send (?:a |the )?message to|tell|notify|inform|remind) (.+)$/iu.exec(words);
  if (!verb) return null;
  const rest = verb[3]!;
  const intro =
    /(?:,? (?:and )?(?:tell|inform|remind|ask) (?:her|him|them)(?: that)?|,? (?:and )?(?:say|saying)(?: that)?|,? (?:and )?let (?:her|him|them) know(?: that)?|:)(?: |$)/iu.exec(
      rest,
    );
  const start = intro ?? / (?:that |(?=(?:when I |I['’ ]|we['’ ]|please |about |to )))/iu.exec(rest);
  return {
    prefix: verb[1],
    head: start ? rest.slice(0, start.index) : rest,
    message: start ? rest.slice(start.index + start[0].length) : "",
  };
}

function recipients(section: string) {
  const names = section.split(/ *, *(?:and )?| (?:and|&|మరియు|ఇంకా|और|aur|mariyu) /iu).map(label);
  if (!names.length || names.length > 3 || new Set(names.map(aliasKey)).size !== names.length) return null;
  // A bad clock or a recurring instruction must not silently become part of a new contact's name.
  const invalid =
    /\b(?:me|back|not|never|or|and|at|in|by|from|on|after|before|tomorrow|today|every|daily|next|later|tonight|morning|evening|am|pm|monday|tuesday|wednesday|thursday|friday|saturday|sunday|call|try|retry|if|repu|kal|someday|soon|noon|midnight|afternoon|night|week|month|minutes?|hours?|days?)\b|ఎల్లుండి|పరసో|परसों|లోపు|లోగా|तक|पहले|रोज|రేపు|గంట|ఉదయం|సాయంత్రం|ప్రతి|వద్దు|చేయకు|मुझे|कल|बजे|सुबह|शाम|रात|नहीं|मत /iu;
  return names.every((name) => placeName.test(name) && name.split(" ").length <= 4 && !invalid.test(name))
    ? names
    : null;
}

function addressing({ head, prefix }: Request, now: number, forecastDay?: string) {
  const section = trim(head);
  function attempt(names: string, time: string) {
    const contacts = recipients(names);
    if (!contacts) return null;
    const window = scheduled(time, now, forecastDay);
    return window && { contacts, ...window };
  }
  if (prefix) return attempt(section, prefix);
  for (const m of section.matchAll(/ /g)) {
    const left = section.slice(0, m.index);
    const right = section.slice(m.index + 1);
    const result = attempt(left, right) ?? attempt(right, left);
    if (result) return result;
  }
  return attempt(section, "");
}

export function parseMessage(words: string, now: number): Draft | null {
  if (!words || words.length > 1000 || !Number.isFinite(now)) return null;
  const { body, options } = instructions(
    clean(words).replace(/^(?:(?:can|could|would) you |please |కృపయా |कृपया )+/iu, ""),
  );
  // A malformed delivery instruction cannot turn into spoken content or grant a retry.
  if (
    /\b(?:retry|try again|try once|call again|speak (?:to (?:him|her|them) )?in|every day|daily)\b|మళ్లీ కాల్|మళ్ళీ కాల్|फिर कॉल|दोबारा कॉल/iu.test(
      body,
    )
  )
    return null;
  const job = conditional(body, now);
  if (!job) return null;
  const route = request(job.body);
  if (!route || route.head.length > 180) return null;
  const language =
    / in (telugu|hindi|english)$/i.exec(route.head) ?? /^in (telugu|hindi|english)(?: that)? /i.exec(route.message);
  if (language) {
    if (options.language) return null;
    options.language = languageOf(language[1]!);
    route.head = route.head.replace(language[0], "");
    route.message = route.message.replace(language[0], "");
  }
  const { condition } = job;
  const when = addressing(route, now, condition?.kind === "rain" ? condition.day : undefined);
  if (!when || (options.retryMinutes && when.at + options.retryMinutes * minute >= when.until)) return null;
  let text = trim(route.message).replace(/^["“](.*)["”]$/u, "$1");
  // A live rail report can verify a station estimate, never the passenger's arrival home.
  if (condition?.kind === "train" && /^when I (?:will |shall )?(?:reach|get) home$/i.test(text)) text = "";
  if (!condition && !text) return null;
  return { ...when, text, reply: false, ...options, ...(condition && { condition }) };
}

/** Always read the entire proposed action back before accepting consent. */
export function readback(draft: Draft, lang: Lang): string {
  const say = (en: string, te: string, hi: string) => ({ en, te, hi })[lang];
  const locale = lang + "-IN";
  const time = (at: number) =>
    new Intl.DateTimeFormat(locale, {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(at);
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, { timeZone: "Asia/Kolkata", day: "numeric", month: "long" }).format(
      inIndia(iso, "00:00")!,
    );
  const people = new Intl.ListFormat(locale, { type: "conjunction" }).format(draft.contacts);
  const languages = {
    en: say("English", "ఇంగ్లీష్", "अंग्रेज़ी"),
    te: say("Telugu", "తెలుగు", "तेलुगु"),
    hi: say("Hindi", "హిందీ", "हिंदी"),
  };
  const language = draft.language
    ? languages[draft.language]
    : say("each contact’s preferred language", "వారికి నచ్చిన భాష", "उनकी पसंद की भाषा");
  const from = time(draft.at);
  const to = time(draft.until);
  const lines = [
    say(
      "Call " + people + " in " + language + ".",
      people + " కు " + language + "లో కాల్ చేస్తాను.",
      people + " को " + language + " में कॉल करूँगी।",
    ),
    say(
      "Starting " + from + " India time. Stop before " + to + ".",
      "భారత కాలమానం ప్రకారం " + from + " నుంచి " + to + " లోపు.",
      "भारतीय समय के अनुसार " + from + " से शुरू करूँगी और " + to + " से पहले रुकूँगी।",
    ),
  ];
  const condition = draft.condition;
  if (condition?.kind === "rain") {
    const place = condition.place;
    if (!place)
      return say("Which place should I check for rain?", "ఏ ఊరిలో వర్షం గురించి చూడాలి?", "किस जगह की बारिश की जानकारी देखूँ?");
    const when = date(condition.day);
    lines.push(
      say(
        "Only if rain is forecast in " + place + " on " + when + ".",
        when + "న " + place + "లో వర్ష సూచన ఉంటేనే.",
        when + " को " + place + " में बारिश का अनुमान हो तभी।",
      ),
    );
  }
  if (condition?.kind === "train") {
    const { train, station, minutes } = condition;
    if (!station) return say("Which station should I check?", "ఏ స్టేషన్‌లో ఆలస్యం చూడాలి?", "किस स्टेशन पर देरी देखूँ?");
    const start = date(condition.originDay ?? isoDay(draft.at));
    lines.push(
      say(
        "Only if train " +
          train +
          " departing " +
          start +
          " is more than " +
          minutes +
          " minutes late at " +
          station +
          ". I can only give the estimated arrival at the station.",
        start +
          "న బయలుదేరే " +
          train +
          " రైలు " +
          station +
          "లో " +
          minutes +
          " నిమిషాల కంటే ఎక్కువ ఆలస్యమైతేనే. స్టేషన్‌కు చేరే అంచనా మాత్రమే చెబుతాను.",
        start +
          " को चलने वाली ट्रेन " +
          train +
          " के " +
          station +
          " पर " +
          minutes +
          " मिनट से ज़्यादा देरी से आने पर ही। सिर्फ़ स्टेशन पहुँचने का अनुमान बताऊँगी।",
      ),
    );
  }
  lines.push(
    draft.text
      ? say("Message ", "సందేశం ", "संदेश ") + "“" + draft.text + "”."
      : say("Share the verified update.", "నిర్ధారించిన సమాచారం చెబుతాను.", "पक्की जानकारी दूँगी।"),
  );
  const retry = draft.retryMinutes;
  if (retry)
    lines.push(
      say(
        "If unanswered, try once more after " + retry + " minutes.",
        "ఎత్తకపోతే " + retry + " నిమిషాల తర్వాత మరోసారి కాల్ చేస్తాను.",
        "जवाब न मिले तो " + retry + " मिनट बाद एक बार फिर कॉल करूँगी।",
      ),
    );
  if (draft.reply)
    lines.push(
      say("Call you back with any reply.", "జవాబు వస్తే మీకు తిరిగి కాల్ చేసి చెబుతాను.", "जवाब मिले तो आपको वापस कॉल करूँगी।"),
    );
  lines.push(
    say("Shall I do this? Say yes to confirm.", "ఇలాగే చేయనా? సరే అయితే అవును అనండి.", "क्या ऐसा करूँ? पुष्टि के लिए हाँ कहें।"),
  );
  return lines.join(" ");
}
