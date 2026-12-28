import { yesNo } from "../sarvam/prism.ts";
import { longNumber } from "../viewing.ts";
import type { Observation, PageElement } from "./browser.ts";

export type Verdict =
  | { decision: "allow"; reason: string; risk: number | null }
  | { decision: "ask"; reason: string; risk: number | null }
  | { decision: "block"; reason: string; risk: number | null };

export interface PlannedAction {
  kind: "click" | "type" | "select";
  element: PageElement;
  text?: string;
  submit?: boolean;
}

export type Judge = typeof yesNo;

const ASK_ABOVE = 0.5;

const BLOCK_REASONS: Record<NonNullable<PageElement["forbidden"]>, string> = {
  password: "it asks for a password",
  otp: "it asks for a one-time code",
  captcha: "it checks that a human is present",
  payment: "it asks for payment or bank details",
  identity: "it asks for an identity number",
};

/** "Train No./Name" or "Medicine name" is the name of a thing. Any other "name" may be a person's. */
const THING =
  /\bname of (?:the )?(?:train|station|place|village|town|city|state|district|crop|commodity|market|mandi|medicine|product|scheme|post office|branch|bank|hospital|mandal|block)\b(?=\s*(?:$|[*:(,/]))|\b(?:train|station|place|village|town|city|state|district|crop|commodity|market|mandi|medicine|product|scheme|post office|branch|bank|hospital|mandal|block|tehsil|taluk|panchayat|variety|generic)(?:\s*(?:no|number|code)\b\.?\s*(?:[/,-]|or|and)?)?\s*name\b/gi;
/** Clicks that only look something up. Used when Prism cannot be reached. */
const LOOKUP =
  /^(?:search|find|show|view|get|go|next|previous|back|home|refresh|apply filter)(?: (?:results|prices|schedule|status|trains|more))?$/i;
const COMMIT =
  /\b(?:submit|send|book now|buy|place order|apply now|register|delete|publish|pay now|sign in|confirm booking)\b/i;
const PERSONAL = /\b(?:name|mobile|telephone|phone|e-?mail|address|date of birth|dob|complaint|message)\b/i;
const sensitive = (field: PageElement) =>
  /^(tel|email|textarea|password)$/i.test(field.role) ||
  !!field.forbidden ||
  PERSONAL.test(field.label.replace(THING, ""));

/** The caller's own details are on the page, or are about to be typed into it. */
export const holdsPersonal = (action: PlannedAction, page: Observation): boolean =>
  page.elements.some((other) => !!other.value && sensitive(other)) ||
  (action.kind !== "click" && (sensitive(action.element) || longNumber(action.text ?? "")));

/**
 * Decides whether the operator may do something, must ask the caller first, or
 * may never do it.
 *
 * 1. Fixed rules come first and no model can overrule them.
 * 2. Sarvam Prism then scores anything that could have an effect in the real world.
 * 3. If Prism cannot answer, the caller is asked. Doubt never means "go ahead".
 */
export async function assess(
  action: PlannedAction,
  page: Observation,
  goal: string,
  judge: Judge = yesNo,
): Promise<Verdict> {
  const { element } = action;
  if (element.forbidden) return { decision: "block", reason: BLOCK_REASONS[element.forbidden], risk: null };

  const hasEffect = action.kind === "click" || (action.kind === "type" && action.submit === true);
  if (!hasEffect) return { decision: "allow", reason: "only fills in the page", risk: null };

  // A direct submission or filled personal field always gets a readback, even on a low score.
  if (
    page.elements.some((other) => !!other.value && sensitive(other)) ||
    (action.kind === "type" && sensitive(element))
  )
    return { decision: "ask", reason: "it may share your personal details", risk: null };
  if (COMMIT.test(element.label))
    return { decision: "ask", reason: "it may send a form or change something for real", risk: null };

  const nearby = page.elements
    .filter((other) => other.value && /^(textbox|search|text|tel|email|number|date|select|textarea)$/.test(other.role))
    .slice(0, 12)
    .map((other) => `${other.label}: ${other.value}`)
    .join("; ");
  const state = [
    `Website: ${page.title} (${page.url})`,
    `The caller asked for: ${goal}`,
    `Filled fields: ${nearby || "none"}`,
    action.kind === "click"
      ? `Next action: click the ${element.role} labelled "${element.label}"`
      : `Next action: type "${action.text}" into "${element.label}" and press Enter`,
  ].join("\n");

  try {
    const scores = await judge(state, {
      commits: {
        ask: "Would this action change something in the real world?",
        yes: "It books, buys, pays, registers, applies, submits an application or complaint, sends a message, signs in, or deletes something",
        no: "It only opens a page, searches, filters or shows information",
      },
      reveals: {
        ask: "Would this action send the caller's private details to the website?",
        yes: "It sends a name, phone number, address, date of birth or another personal detail of the caller",
        no: "It sends no personal details; place names, crop names and train numbers are not personal",
      },
    });
    if (![scores.commits, scores.reveals].every((score) => Number.isFinite(score) && score >= 0 && score <= 1))
      return { decision: "ask", reason: "the risk check was inconclusive", risk: null };
    const risk = Math.max(scores.commits, scores.reveals);
    if (risk < ASK_ABOVE) return { decision: "allow", reason: "only looks something up", risk };
    return {
      decision: "ask",
      reason: scores.commits >= scores.reveals ? "it changes something for real" : "it shares your personal details",
      risk,
    };
  } catch {
    if (LOOKUP.test(element.label.trim()) && !nearby && action.kind === "click") {
      return { decision: "allow", reason: "a plain lookup; the risk check was unavailable", risk: null };
    }
    return { decision: "ask", reason: "the risk check was unavailable", risk: null };
  }
}

/** Did the caller really say yes? Silence, doubt and "wait" all count as no. */
export async function callerAgreed(
  question: string,
  reply: string,
  judge: Judge = yesNo,
): Promise<{ agreed: boolean; score: number }> {
  const { agreed } = await judge(`The operator asked: ${question}\nThe caller replied: ${reply}`, {
    agreed: {
      ask: "Did the caller clearly agree to go ahead?",
      yes: "A clear yes, in any Indian language or English",
      no: "A no, a question, hesitation, or something unrelated",
    },
  });
  return { agreed: agreed >= 0.7 && agreed <= 1, score: agreed };
}

/**
 * A reply without a lookup may only repeat what was checked before. "And tomorrow morning?" is a new
 * question, and the model likes to bend the last answer until it fits.
 */
export async function fromMemory(before: string, words: string, reply: string, judge: Judge = yesNo): Promise<boolean> {
  const { asks, fact } = await judge(
    `What was said on this call so far. The operator's answers in it were checked:\n${before || "(nothing yet)"}\n\nThe caller now says: ${words}\nThe operator is about to reply: ${reply}`,
    {
      asks: {
        ask: "Does the caller now ask for information that the checked answers above do not give?",
        yes: "It is their first question, or about another day, time of day, place, person or thing than the checked answers, such as the same price in another town",
        no: "They ask to repeat or explain a checked answer, greet, thank, agree, ask what the service can do, ask for a call or a reminder, or tell something",
      },
      fact: {
        ask: "Does the reply state a concrete fact about the world as the answer?",
        yes: "It gives a time, price, number, name, place, weather or rule",
        no: "It only asks back, says that it will look, says that it cannot or does not know, or talks about the service itself",
      },
    },
  );
  // A question about the same answer came out near 0.55, and every new question above 0.9.
  return asks >= 0.75 && fact >= 0.5;
}

// Only the caller's current words can grant daily permission. The planner's
// arguments, a translation and yesterday's saved tasks are not evidence.
const dailyFrequency = [
  / (?:daily|(?:every|each) (?:day|morning|afternoon|evening|night)|(?:call|ring|remind) me everyday) /u,
  / (?:ప్రతి ?(?:రోజు|రోజూ|దినం|ఉదయం|సాయంత్రం|రాత్రి)|రోజూ|రోజుకి ఒక్కసారి|డైలీ|prathi ?roju|prati ?roju|roju|rojuu) /u,
  / (?:रोज़?(?:ाना)?|हर (?:दिन|सुबह|शाम|रात)|प्रतिदिन|roz|roj|har din|दररोज|रोज सकाळी) /u,
  / (?:தினமும்|ஒவ்வொரு நாளும்|ಪ್ರತಿದಿನ|ಪ್ರತಿ ದಿನ|ದಿನವೂ|എല്ലാ ദിവസവും|ദിവസവും|ദിനവും) /u,
  / (?:દરરોજ|રોજ|દર દિવસે|প্রতিদিন|রোজ|প্রতি দিন|ਰੋਜ਼|ਹਰ ਰੋਜ਼|ਹਰ ਦਿਨ|ପ୍ରତିଦିନ|ସବୁଦିନ) /u,
];
const dailyAction = [
  / (?:call|ring|phone|remind) me | (?:set|schedule|give me) (?:me )?(?:a )?(?:daily )?(?:callback|call|reminder) |^ (?:please )?(?:call|ring|phone) (?:daily|every|each) /u,
  / (?:ఫోన్|కాల్|ఫోను|గుర్తు|call|phone|remind) (?:చేయండి|చెయ్యండి|చేయి|చెయ్యి|చేయ్|చెయ్|చేయవా|చేస్తారా|చేయగలరా|chey|cheyy?i|cheyy?andi) /u,
  / (?:फ़ोन|फोन|कॉल|याद|call|phone|yaad) (?:करो|करना|करें|कर|करा|कीजिए|कीजिये|दिलाओ|दिलाना|दिलाएं|दिला|करून द्या|karo|karna|dilana) /u,
  / (?:அழைக்கவும்|அழை|அழையுங்கள்|நினைவூட்டு|போன் செய்யவும்|ಕರೆ ಮಾಡಿ|ನೆನಪಿಸಿ|വിളിക്കുക|വിളിക്കൂ|ഓർമ്മിപ്പിക്കുക) /u,
  / (?:ફોન કરો|કૉલ કરો|યાદ કરાવો|ফোন করো|ফোন করুন|মনে করিয়ে দাও|ਫੋਨ ਕਰੋ|ਫ਼ੋਨ ਕਰੋ|ਯਾਦ ਕਰਾਓ|ଫୋନ କରନ୍ତୁ|ଫୋନ୍ କରନ୍ତୁ) /u,
];
// The daily scheduler cannot enforce a condition, an end date or exceptions.
const restrictedDaily = [
  / (?:no|don't|dont|not|never|cancel|stop|skip|maybe|if|when|whenever|only|except|unless|until|till|through|instead|once tomorrow|this week|this month|weekdays|weekends|alternate|limited time|just this once|for (?:the )?(?:next )?\S+ (?:days?|weeks?|months?)) /u,
  / (?:వద్దు|కాదు|కాకుండా|ఆపు|ఆపండి|రద్దు|మాత్రమే|ఒకవేళ|వరకు|చేయకు|చెయ్యకు|చేయకండి|చెయ్యకండి|చేయొద్దు|చెయ్యొద్దు|చేయవద్దు|రోజులు|vaddu|oddu|cheyy?aku|cheyy?akandi|cheyy?oddu|ayithe|aithe) |(?:తే|ప్పుడు|గానే) /u,
  / (?:नहीं|नही|ना|मत|बंद|रद्द|सिर्फ|सिर्फ़|केवल|जब|अगर|यदि|तो|तक|होने पर|दिनों|mat|nahi|agar|jab|नको|नाही) /u,
  / (?:வேண்டாம்|வேண்டியது இல்லை|ಬೇಡ|ಬೇಡಿ|വേണ്ട|નહીં|નથી|ના|না|নয়|ਨਹੀਂ|ਨਾ|ନାହିଁ) /u,
];

/** A model may reject an explicit daily schedule. It cannot grant one by itself. */
export async function wantsEveryDay(said: string, judge: Judge = yesNo): Promise<boolean> {
  const words =
    " " +
    said
      .normalize("NFC")
      .toLowerCase()
      .replace(/[\u200c\u200d]/gu, "")
      .replace(/’/g, "'")
      .replace(/[^\p{L}\p{M}\p{N}']+/gu, " ")
      .trim() +
    " ";
  if (
    !dailyFrequency.some((r) => r.test(words)) ||
    !dailyAction.some((r) => r.test(words)) ||
    restrictedDaily.some((r) => r.test(words))
  )
    return false;
  // "Call me tomorrow with the daily prices" describes the data, not a repeat.
  if (
    / daily (?:prices?|rates?|updates?|news|trains?|forecast|reports?|schedule|results?) /u.test(words) &&
    !/ (?:every|each) (?:day|morning|afternoon|evening|night) | (?:call|phone|ring|remind) me daily /u.test(words)
  )
    return false;
  try {
    const { daily } = await judge(
      `The caller said: ${said}`,
      {
        daily: {
          ask: "Does the caller explicitly request a recurring call or reminder every day?",
          yes: "The caller wants a phone call every day, unconditionally, with no end date or skipped days.",
          no: "A single call, event alert, cancellation, uncertainty, limited series, asking about daily data or trains, or agreeing without stating daily recurrence.",
        },
      },
      { timeoutMs: 1200, retries: 0 },
    );
    return Number.isFinite(daily) && daily >= 0.75 && daily <= 1;
  } catch {
    return false;
  }
}

/** "Hang up now, and ring me at nine." Ending the call would lose the second half. */
export async function wantsMoreThanGoodbye(said: string, judge: Judge = yesNo): Promise<boolean> {
  const { more } = await judge(
    `The operator of a phone service is about to end the call. The caller said: ${said}`,
    {
      more: {
        ask: "Besides ending the call, does the caller still want something from the operator?",
        yes: "They want to be rung back or reminded, now or at a time, or they ask one more question",
        no: "They only say goodbye, thank, say that they need nothing else, or ask to end the call",
      },
    },
    { timeoutMs: 1200, retries: 0 },
  );
  // Of 20 such sentences every goodbye came out at 0.06 or less, and every wish at 0.57 or more.
  return more >= 0.4;
}

/** "Will it rain in Patna, and how do I apply for the scheme?" One lookup cannot answer both. In doubt it is one question. */
export async function anotherQuestion(
  said: string,
  first: string,
  second: string,
  judge: Judge = yesNo,
): Promise<boolean> {
  const { apart } = await judge(
    `The caller said: ${said}\nThe first question that is looked up: ${first}\nA possible second question: ${second}`,
    {
      apart: {
        ask: "Does the second question ask for something that the answer to the first one does not give?",
        yes: "It is about another subject: rain and a scheme, a train and a price, or the prices of two different things or towns",
        no: "It repeats, explains or continues the first one, or both are about the same scheme, train, person or price",
      },
    },
    { timeoutMs: 1500, retries: 0 },
  );
  return apart >= 0.6;
}

/** "Who is the collector here, and how do I apply for PM Kisan?" The saved guide would answer only half of it. */
export async function moreThanScheme(said: string, judge: Judge = yesNo): Promise<boolean> {
  const { more } = await judge(
    `The caller said: ${said}`,
    {
      more: {
        ask: "Besides a government scheme, does the caller also ask about something else?",
        yes: "They also want to know about another subject, such as a person, an office, the weather, a price or a journey",
        no: "Every part is about the scheme: who gets it, how much, when, which papers, where or how to apply, or why they need it",
      },
    },
    { timeoutMs: 1200, retries: 0 },
  );
  return more >= 0.7;
}

/** What new words mean for a question that waits for its turn. */
export async function aboutWaiting(
  said: string,
  waiting: string,
  judge: Judge = yesNo,
): Promise<{ again: boolean; off: boolean }> {
  const { again, off } = await judge(
    `The operator is busy with something else. After that the operator will look this up for the caller: ${waiting}\nThe caller now says: ${said}`,
    {
      again: {
        ask: "Does the caller ask that waiting question again, or correct it?",
        yes: "They repeat it, add a detail to it, or replace it with what they really meant",
        no: "They ask a new question, talk about the other thing, or only wait",
      },
      off: {
        ask: "Does the caller say that the waiting question is no longer needed?",
        yes: "They take it back, or want nothing more at all, for example because somebody has told them already",
        no: "They still want it, take back only something else, or do not speak about it",
      },
    },
    { timeoutMs: 1500, retries: 0 },
  );
  return { again: again >= 0.7, off: off >= 0.7 };
}
