import { randomInt } from "node:crypto";
import type { ServerResponse } from "node:http";
import type { CallEvent } from "./call.ts";
import { englishLetters } from "./operator/letters.ts";
import type { Tool } from "./sarvam/chat.ts";

/**
 * Lets other people watch a phone call: they see the browser work while the caller talks.
 * Nobody can watch before the caller asks for a code. Watchers get the question as the operator looks it up,
 * the public website and the checked answer. They never get the caller's own words or the operator's free
 * speech, because both can hold more than the question. A form, a reminder, or a page that the caller's
 * details were typed into is not shown at all.
 */
export type Sight =
  | { type: "hello"; at: number }
  | { type: "asked"; at: number; goal: string; site: string }
  /** The public question or the checked answer in the caller's language. */
  | { type: "caption"; at: number; part: "question" | "answer"; text: string }
  | { type: "screen"; at: number; image: string; url: string; title: string }
  | { type: "step"; at: number; text: string }
  | { type: "gate"; at: number; decision: string; action: string }
  | { type: "held"; at: number; text: string }
  | (Extract<CallEvent, { type: "proof" }> & { at: number })
  | { type: "result"; at: number; found: boolean; stopped: boolean }
  | { type: "private"; at: number }
  | { type: "ended"; at: number };

export interface Viewer {
  send(sight: Sight): void;
  end(): void;
}

const MOST_VIEWERS = 20;
/** A code is not given out again while somebody may still have the old one in mind. */
const REST_MS = 10 * 60_000;
/** Different wrong codes from one address. A hall full of people can share one. */
const MISSES_EACH = 30;
const MISSES_IN_ALL = 120;
/** Enough for one question, also a slow one. */
const MOST_SIGHTS = 60;

/** A phone, account or card number, also with gaps or in words. */
const LONG_NUMBER = /\p{Nd}(?:[\s,.()-]{0,3}\p{Nd}){8,}|(?:\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|double|triple)\b[\s,.-]*){7,}/iu;
/** Their own papers, people and health. */
const OWN = /\b(?:my|his|her|their|our|(?:the )?caller['’]?s?)\s+(?:[\w-]+\s+){0,2}?(?:name|number|phone|mobile|address|birth|account|aadhaar|pan|passport|husband|wife|son|daughter|mother|father|sister|brother|child|baby|family|illness|disease|treatment|test|medicine|tablets?|pregnancy|booking|application|ticket|order|complaint|pension|salary|loan|policy|bill|certificate|case|result|marks)\b/i;
const STATUS = /\b(?:status|details|track\w*)\b.*\b(?:booking|application|ticket|pnr|order|complaint|pension|refund|payment|loan|claim)\b|\bpnr\b/i;

export const longNumber = (text: string): boolean => LONG_NUMBER.test(text);
/** A question about the caller and not about the world. */
export const aboutThemselves = (goal: string): boolean => longNumber(goal) || OWN.test(goal) || STATUS.test(goal);

/** What the watchers of one call may see. */
export class Show {
  code: string | null = null;
  readonly viewers = new Set<Viewer>();
  /** The lookup that runs now, or ran last, may be seen. */
  private shown = false;
  private running = false;
  private goal = "";
  private sights: Sight[] = [];
  private screen: Sight | null = null;
  private desk: Viewings;

  constructor(desk: Viewings) {
    this.desk = desk;
  }

  /** The caller wants others to watch, from this moment. The same call keeps its code. */
  open(): string {
    if (this.code) return this.code;
    // A lookup that is over was made while nobody could watch.
    if (!this.running) this.wipe();
    return (this.code = this.desk.give(this));
  }

  close(): void {
    if (this.code) this.desk.retire(this.code);
    this.code = null;
    this.wipe();
    for (const viewer of this.viewers) {
      viewer.send({ type: "ended", at: Date.now() });
      viewer.end();
    }
    this.viewers.clear();
  }

  join(viewer: Viewer): void {
    this.viewers.add(viewer);
    for (const sight of [{ type: "hello", at: Date.now() } as const, ...this.sights, ...(this.screen ? [this.screen] : [])]) viewer.send(sight);
  }

  note(event: CallEvent): void {
    const at = Date.now();
    if (event.type === "ended") return this.close();
    if (event.type === "task" && event.state === "started") {
      this.wipe();
      this.running = true;
      this.goal = event.goal;
      this.shown = !event.private && !aboutThemselves(event.goal);
      return this.tell(this.shown ? { type: "asked", at, goal: event.goal, site: event.site ?? "" } : { type: "private", at });
    }
    if (event.type === "task") this.running = false;
    if (!this.shown) return;
    if (event.type === "task") return this.tell({ type: "result", at, found: event.state === "done", stopped: !!event.stopped });
    if (event.type === "caption") return void (event.goal === this.goal && this.tell({ type: "caption", at, part: event.part, text: event.text }));
    // The checks on the operator's spoken words come later, and can name other things that were said.
    if (!this.running) return;
    if (event.type === "private") {
      this.wipe();
      this.tell({ type: "private", at });
    } else if (event.type === "screen") {
      this.screen = { type: "screen", at, image: event.image, url: event.url, title: event.title };
      for (const viewer of this.viewers) viewer.send(this.screen);
    } else if (event.type === "step") this.tell({ type: "step", at, text: event.shown ?? event.text });
    else if (event.type === "gate") this.tell({ type: "gate", at, decision: event.decision, action: event.action });
    else if (event.type === "rejected") this.tell({ type: "held", at, text: event.problem });
    else if (event.type === "proof") this.tell({ ...event, at, canReplay: false });
  }

  private wipe(): void {
    this.shown = false;
    this.sights = [];
    this.screen = null;
  }

  private tell(sight: Sight): void {
    this.sights.push(sight);
    // The question stays, so somebody who comes late still knows what this is about.
    if (this.sights.length > MOST_SIGHTS) this.sights.splice(1, 1);
    for (const viewer of this.viewers) viewer.send(sight);
  }
}

/** All calls that can be watched now, by their code. */
export class Viewings {
  private shows = new Map<string, Show>();
  private rested = new Map<string, number>();
  private misses: { who: string; code: string; at: number }[] = [];
  private now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** For a new call. It has no code yet, so nobody can find it. */
  start(): Show {
    return new Show(this);
  }

  /** Four digits are easy to hear and type. Wrong tries are limited, because they are also easy to guess. */
  give(show: Show): string {
    for (const [code, at] of this.rested) if (this.now() - at > REST_MS) this.rested.delete(code);
    let code: string;
    do code = String(randomInt(1000, 10_000));
    while (this.shows.has(code) || this.rested.has(code));
    this.shows.set(code, show);
    return code;
  }

  retire(code: string): void {
    this.shows.delete(code);
    this.rested.set(code, this.now());
  }

  find(code: unknown, who: string): Show | "wrong" | "over" | "full" | "too many" {
    this.misses = this.misses.filter((miss) => this.now() - miss.at < REST_MS);
    if (this.misses.length >= MISSES_IN_ALL || this.misses.filter((miss) => miss.who === who).length >= MISSES_EACH) return "too many";
    const typed = typeof code === "string" ? code.slice(0, 8) : "";
    const show = this.shows.get(typed);
    if (show) return show.viewers.size < MOST_VIEWERS ? show : "full";
    // The code of a call that just ended is an honest try.
    if (this.now() - (this.rested.get(typed) ?? -Infinity) < REST_MS) return "over";
    if (!this.misses.some((miss) => miss.who === who && miss.code === typed)) this.misses.push({ who, code: typed, at: this.now() });
    return "wrong";
  }
}

const BEAT_MS = 20_000;

/** Sends the sights to a page as they happen. A slow connection misses pictures, never words. */
export function watchOver(response: ServerResponse, show: Show): void {
  response.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  const viewer: Viewer = {
    send(sight) {
      if (response.destroyed || response.writableEnded) return;
      if (sight.type === "screen" && response.writableLength > 500_000) return;
      if (response.writableLength > 2_000_000) return void response.destroy();
      response.write(`data: ${JSON.stringify(sight)}\n\n`);
    },
    end: () => void response.end(),
  };
  const beat = setInterval(() => response.write(": still here\n\n"), BEAT_MS);
  beat.unref();
  const gone = () => {
    clearInterval(beat);
    show.viewers.delete(viewer);
  };
  response.on("close", gone);
  response.on("error", gone);
  show.join(viewer);
}

export const shareTool: Tool = {
  type: "function",
  function: {
    name: "share_call",
    description: "Give the caller a watch code, so that other people can watch this call on the Trunk Call web page, or stop that. Use it only when the caller asks for a watch code, wants to show this call to somebody, or wants nobody to watch any more.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["on"],
      properties: { on: { type: "boolean", description: "true to give the code or repeat it, false when nobody may watch any more" } },
    },
  },
};

/** "Watch code", as it sounds in every script: వాచ్ కోడ్, वॉच कोड, வாட்ச் கோட். Not a watch shop, and not the town of Kota. */
const CODE = /\b(?:watch|vatch|vach(?:ch)?|voch|oyach|ach)[\s-]*(?:code|kod(?:[ue]|n[iu]|annu|t[ai])?|kot(?:u|ai)?)\b/i;
const STOP = /\b(?:stop|stap|satap|shtap|cancel|close|remove|hide|end|off|ap(?:andi|eyandi|u|ey)|tiseyandi|raddu?|bandh?a?|hatao|hata|rok\w*|nirutt\w*|nillis\w*|nirtt\w*|thamb\w*)\b/i;
const NOT = /\b(?:no|not|don['’]?t|never|without|vaddu|nahin?|mat|na|ventam|venta|beda|nako|nathi)\b/i;
const STOP_WATCHING = /\b(?:stop|stap|satap|shtap|srropp)\s+(?:watching|vaching|voching|vatchin\w*|vachching|oyachin\w*|achin)\b/i;
const FILLER = /\b(?:please|give|get|me|tell|say|read|repeat|again|once|more|my|the|a|i|want|need|can|could|you|for|this|call|now|what|is|show|it|to|stop|cancel|close|watching)\b/gi;

/** What the caller wants with the watch code. Null leaves it to the model. `more` means they said something else as well. */
export function watchWish(words: string): { want: "open" | "close"; more: boolean } | null {
  const letters = englishLetters(words);
  const want = STOP_WATCHING.test(letters) || (CODE.test(letters) && STOP.test(letters)) ? "close" : CODE.test(letters) && !NOT.test(letters) ? "open" : null;
  return want && { want, more: (letters.replace(CODE, " ").replace(FILLER, " ").match(/[\p{L}\p{N}]+/gu) ?? []).length > 3 };
}

const CODE_WORDS: Record<string, [tell: (code: string) => string, next: string]> = {
  en: [(code) => `Your watch code is ${code}. Once more: ${code}. Anyone who types it on the Trunk Call web page sees what you ask me to look up. Forms and reminders stay hidden.`, "What should I look up?"],
  hi: [(code) => `आपका वॉच कोड है ${code}। फिर से सुनिए: ${code}। ट्रंक कॉल के वेब पेज पर यह कोड डालने वाले देख सकेंगे कि आप मुझसे क्या ढूँढने को कहते हैं। फ़ॉर्म और रिमाइंडर छिपे रहेंगे।`, "बताइए, क्या देखूँ?"],
  te: [(code) => `మీ వాచ్ కోడ్ ${code}. మళ్ళీ చెప్తున్నాను: ${code}. ట్రంక్ కాల్ వెబ్ పేజీలో ఈ కోడ్ టైప్ చేసిన వాళ్ళకి మీరు నన్ను ఏం వెతకమన్నారో కనిపిస్తుంది. ఫారాలు, రిమైండర్లు కనిపించవు.`, "చెప్పండి, ఏం చూడాలి?"],
  ta: [(code) => `உங்கள் வாட்ச் கோட் ${code}. மறுபடியும் சொல்றேன்: ${code}. டிரங்க் கால் இணையப் பக்கத்தில் இதை டைப் செய்பவர்களுக்கு நீங்கள் என்னைத் தேடச் சொல்வது தெரியும். படிவங்களும் நினைவூட்டல்களும் தெரியாது.`, "சொல்லுங்க, என்ன பார்க்கணும்?"],
  kn: [(code) => `ನಿಮ್ಮ ವಾಚ್ ಕೋಡ್ ${code}. ಮತ್ತೊಮ್ಮೆ ಹೇಳುತ್ತೇನೆ: ${code}. ಟ್ರಂಕ್ ಕಾಲ್ ವೆಬ್ ಪುಟದಲ್ಲಿ ಈ ಕೋಡ್ ಟೈಪ್ ಮಾಡಿದವರಿಗೆ ನೀವು ನನಗೆ ಏನು ಹುಡುಕಲು ಹೇಳುತ್ತೀರಿ ಎಂಬುದು ಕಾಣುತ್ತದೆ. ಫಾರ್ಮ್‌ಗಳು ಮತ್ತು ರಿಮೈಂಡರ್‌ಗಳು ಕಾಣುವುದಿಲ್ಲ.`, "ಹೇಳಿ, ಏನು ನೋಡಲಿ?"],
  ml: [(code) => `നിങ്ങളുടെ വാച്ച് കോഡ് ${code}. ഒന്നുകൂടി പറയാം: ${code}. ട്രങ്ക് കോൾ വെബ് പേജിൽ ഈ കോഡ് ടൈപ്പ് ചെയ്യുന്നവർക്ക് നിങ്ങൾ എന്നോട് തിരയാൻ പറയുന്നത് കാണാം. ഫോമുകളും റിമൈൻഡറുകളും കാണില്ല.`, "പറയൂ, എന്താണ് നോക്കേണ്ടത്?"],
  mr: [(code) => `तुमचा वॉच कोड आहे ${code}. पुन्हा सांगते: ${code}. ट्रंक कॉलच्या वेब पेजवर हा कोड टाकणाऱ्यांना तुम्ही मला काय शोधायला सांगता ते दिसेल. फॉर्म आणि रिमाइंडर दिसणार नाहीत.`, "सांगा, काय पाहू?"],
  gu: [(code) => `તમારો વૉચ કોડ છે ${code}. ફરીથી સાંભળો: ${code}. ટ્રંક કૉલના વેબ પેજ પર આ કોડ લખનારને દેખાશે કે તમે મને શું શોધવાનું કહો છો. ફોર્મ અને રિમાઇન્ડર દેખાશે નહીં.`, "બોલો, શું જોઈ આપું?"],
  bn: [(code) => `আপনার ওয়াচ কোড হল ${code}। আবার বলছি: ${code}। ট্রাঙ্ক কলের ওয়েব পেজে যাঁরা এই কোড লিখবেন, তাঁরা দেখতে পাবেন আপনি আমাকে কী খুঁজতে বলছেন। ফর্ম আর রিমাইন্ডার দেখা যাবে না।`, "বলুন, কী দেখব?"],
  pa: [(code) => `ਤੁਹਾਡਾ ਵਾਚ ਕੋਡ ਹੈ ${code}। ਫਿਰ ਸੁਣੋ: ${code}। ਟਰੰਕ ਕਾਲ ਦੇ ਵੈੱਬ ਪੇਜ 'ਤੇ ਇਹ ਕੋਡ ਭਰਨ ਵਾਲਿਆਂ ਨੂੰ ਦਿਸੇਗਾ ਕਿ ਤੁਸੀਂ ਮੈਨੂੰ ਕੀ ਲੱਭਣ ਲਈ ਕਹਿੰਦੇ ਹੋ। ਫ਼ਾਰਮ ਅਤੇ ਰਿਮਾਈਂਡਰ ਲੁਕੇ ਰਹਿਣਗੇ।`, "ਦੱਸੋ, ਕੀ ਦੇਖਾਂ?"],
  od: [(code) => `ଆପଣଙ୍କ ୱାଚ୍ କୋଡ୍ ହେଉଛି ${code}। ପୁଣି କହୁଛି: ${code}। ଟ୍ରଙ୍କ କଲ୍‌ର ୱେବ୍ ପେଜରେ ଏହି କୋଡ୍ ଲେଖୁଥିବା ଲୋକେ ଦେଖିପାରିବେ ଆପଣ ମୋତେ କଣ ଖୋଜିବାକୁ କହୁଛନ୍ତି। ଫର୍ମ ଓ ରିମାଇଣ୍ଡର ଦେଖାଯିବ ନାହିଁ।`, "କୁହନ୍ତୁ, କଣ ଦେଖିବି?"],
};

/** Read out digit by digit, twice, because nobody can see it. */
export function codeWords(code: string, language: string, free: boolean): string {
  const [tell, next] = CODE_WORDS[language] ?? CODE_WORDS.en!;
  return tell([...code].join(", ")) + (free ? ` ${next}` : "");
}
