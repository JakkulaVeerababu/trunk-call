import { randomInt } from "node:crypto";
import type { ServerResponse } from "node:http";
import type { CallEvent } from "./call.ts";
import { englishLetters } from "./operator/letters.ts";
import type { Tool } from "./sarvam/chat.ts";
import { yesNo } from "./sarvam/prism.ts";

/**
 * Lets other people watch a phone call: they see the browser work while the caller talks.
 * Nobody can watch before the caller asks for a code. Watchers get the question as the operator looks it up,
 * the public website and the checked answer. They never get the caller's own words or the operator's free
 * speech, because both can hold more than the question. Sarvam Prism reads everything the caller says for a
 * lookup before anything of it is shown. If one word of that is private, or if Prism cannot say, the whole
 * lookup stays hidden. So does a form, a reminder, or a page with the caller's details.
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
  /** `stopped` when the caller sent everybody away, and not when they hung up. */
  | { type: "ended"; at: number; stopped: boolean };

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
const LONG_NUMBER =
  /\p{Nd}(?:[\s,.()-]{0,3}\p{Nd}){8,}|(?:\b(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|double|triple)\b[\s,.-]*){7,}/iu;
const DATE = /\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b|\b\d{4}-\d{2}-\d{2}\b/g;
/** The number of a hall ticket, bill, booking or vehicle. Train numbers have five digits. */
const PIN = /\b(?:pin ?code|postal code)(?: (?:number|no\.?|is))?\W{0,3}\d{6}\b/gi;
const PAPERS =
  /\b(?:number|no|id|roll|ticket|service|consumer|survey|application|booking|order|complaint|reference)\b\W{0,3}[a-z]{0,6}[-/]?\d{6,}|\bpnr\b/i;
const PLATE = /\b[A-Z]{2}[ -]?\d{1,2}[ -]?[A-Z]{1,3}[ -]?\d{4}\b/;
/** Their own papers, people and health. */
const OWN =
  /\b(?:my|our|(?:the )?caller['’]?s?)\s+(?:[\w-]+\s+){0,2}?(?:names?|phone|mobile|birth|accounts?|balance|aadhaar|pan|passport|ration card|husband|wife|sons?|daughters?|child|children|baby|family|illness|disease|cancer|diabetes|pregnancy|treatment|medicines?|tablets?|bookings?|applications?|tickets?|orders?|complaints?|pension|salary|loans?|polic(?:y|ies)|bills?|certificates?|case|results?|marks|installments?)\b/i;
/** "Status of the gas booking", which only one person asks. */
const STATUS =
  /\bstatus of (?:[\w-]+ ){0,3}?(?:booking|application|complaint|refund|claim|order|parcel|payment|grievance|petition|case)\b/i;

export const longNumber = (text: string): boolean => LONG_NUMBER.test(text.replace(DATE, " "));
/** Certainly about the caller and not about the world. What this misses, Prism has to catch. */
export const aboutThemselves = (goal: string): boolean =>
  longNumber(goal) || PAPERS.test(goal.replace(PIN, " ")) || PLATE.test(goal) || OWN.test(goal) || STATUS.test(goal);

const PRIVATE =
  "It tells an illness, a pregnancy, an age, money or debts, an exam result, a booking, bill, application or complaint, a family matter, a name, a phone number or a home of the caller or of a person they know";
const PUBLIC =
  "Anybody could say it: a price, the weather, a train, a place, an office, a hospital, a scheme, a rule, sports, news or another general fact, also when it is for their own village, crop or journey";

/** Something that says no name and no age, and still is nobody else's business. */
export const DELICATE = {
  ask: "Could it embarrass or harm the caller if their neighbours learned that they asked this?",
  yes: "HIV, mental illness, abortion, an unwanted pregnancy, addiction, debt, divorce, violence at home, or trouble with the police",
  no: "Prices, weather, trains, places, offices, hospitals in general, schemes, sports, news, or a common medicine",
};

/**
 * Asked before anybody sees a lookup, and again when the caller adds something. In doubt the answer is no.
 * `earlier` is all that the caller said in this call, because the question can come from words of long ago.
 */
export async function mayBeSeen(question: string, words: string, earlier = "", judge = yesNo): Promise<boolean> {
  if (aboutThemselves(question)) return false;
  const found: Record<string, number> | null = await judge<string>(
    `${earlier ? `Earlier in the call the caller said:\n${earlier}\n\n` : ""}A caller asks a telephone operator to look something up on a public website.\nThe question: ${question}\nThe caller's own words: ${words || question}`,
    {
      own: {
        ask: "Does the question tell something about the private life of the caller, or of a person they know?",
        yes: PRIVATE,
        no: PUBLIC,
      },
      told: {
        ask: "Do the caller's own words tell something about their private life, or about a person they know?",
        yes: PRIVATE,
        no: PUBLIC,
      },
      delicate: DELICATE,
      ...(earlier
        ? {
            taken: {
              ask: "Does the question use something private that the caller told earlier about themselves or a person they know?",
              yes: "An illness, a name, money, a family matter or another private thing from before is part of the question",
              no: "The question holds nothing private, or only a place, crop, day or train from before",
            },
          }
        : {}),
    },
  ).catch(() => null);
  return !!found && Object.values(found).every((score) => score < 0.5);
}

/** Which place, crop, day or train they mean is part of the question. The reply is checked as well. */
export const asksPlainly = (question: string): boolean =>
  /\b(?:district|state|village|town|city|mandal|area|crop|variety|vegetable|market|mandi|date|day|month|train|station)\b/i.test(
    question,
  ) &&
  !/\b(?:phone|mobile|address|age|how old|birth|born|family|live|house|door|street|aadhaar|patient|pregnan\w*|illness|disease|cancer|treatment|surgery|income|salary|account|caste|died|(?:your|full|first|last|father'?s?|husband'?s?) name)\b/i.test(
    question,
  ) &&
  !aboutThemselves(question);

/** What the watchers of one call may see. */
export class Show {
  code: string | null = null;
  readonly viewers = new Set<Viewer>();
  /** Of the lookup that runs now, or ran last. */
  private state: "none" | "checking" | "shown" | "hidden" = "none";
  private running = false;
  /** The caller sent everybody away. What they ask before they give out a new code stays theirs. */
  private sentAway = false;
  /** A comparison with the caller's own costs. */
  private costs = false;
  private goal = "";
  private sights: Sight[] = [];
  private screen: Sight | null = null;
  /** What happened since the check began. It is shown, or thrown away, when Prism has answered. */
  private held: Sight[] = [];
  private desk: Viewings;

  constructor(desk: Viewings) {
    this.desk = desk;
  }

  /** The caller wants others to watch, from this moment. The same call keeps its code. */
  open(): string {
    if (this.code) return this.code;
    // A lookup that is over was made while nobody could watch.
    if (!this.running) this.wipe("none");
    return (this.code = this.desk.give(this));
  }

  close(stopped = false): void {
    if (this.code) this.desk.retire(this.code);
    this.code = null;
    this.sentAway ||= stopped;
    this.wipe(this.running ? "hidden" : "none");
    for (const viewer of this.viewers) {
      viewer.send({ type: "ended", at: Date.now(), stopped });
      viewer.end();
    }
    this.viewers.clear();
  }

  join(viewer: Viewer): void {
    this.viewers.add(viewer);
    viewer.send({ type: "hello", at: Date.now() });
    for (const sight of [...this.sights, ...(this.screen ? [this.screen] : [])]) viewer.send(sight);
  }

  note(event: CallEvent): void {
    const at = Date.now();
    if (event.type === "ended") return this.close();
    if (event.type === "task" && event.state === "started") {
      this.running = true;
      this.goal = event.goal;
      this.costs = !!event.costs;
      const hidden = event.private || aboutThemselves(event.goal) || this.apart;
      this.wipe(hidden ? "hidden" : event.checked ? "shown" : "checking");
      return this.tell(
        hidden ? { type: "private", at } : { type: "asked", at, goal: event.goal, site: event.site ?? "" },
      );
    }
    const { running } = this;
    if (event.type === "task") this.running = false;
    if (this.state !== "checking" && this.state !== "shown") return;
    if (event.type === "private") {
      // Said about something else, after a lookup that was public.
      if (this.state === "shown" && !running) return;
      this.wipe("hidden");
      return this.tell({ type: "private", at });
    }
    if (event.type === "checking") return void (this.state = "checking");
    if (event.type === "checked") {
      if (this.state !== "checking" || event.goal !== this.goal) return;
      this.state = "shown";
      for (const sight of this.held.splice(0)) this.tell(sight);
      return;
    }
    if (event.type === "task")
      return this.tell({ type: "result", at, found: event.state === "done", stopped: !!event.stopped });
    if (event.type === "caption")
      return void (event.goal === this.goal && this.tell({ type: "caption", at, part: event.part, text: event.text }));
    // The checks on the operator's spoken words come later, and can name other things that were said.
    if (!running) return;
    if (event.type === "screen")
      this.tell({ type: "screen", at, image: event.image, url: event.url, title: event.title });
    else if (event.type === "step") this.tell({ type: "step", at, text: event.shown ?? event.text });
    else if (event.type === "gate") this.tell({ type: "gate", at, decision: event.decision, action: event.action });
    else if (event.type === "rejected") this.tell({ type: "held", at, text: event.problem });
    else if (event.type === "proof")
      this.tell(
        this.costs
          ? { type: "step", at, text: "Compared the markets. What the caller pays and earns stays on the phone" }
          : { ...event, at, canReplay: false },
      );
  }

  private wipe(state: Show["state"]): void {
    this.state = state;
    this.sights = [];
    this.held = [];
    this.screen = null;
  }

  /** What is asked now is not for those who get a code later. */
  get apart(): boolean {
    return this.sentAway && !this.code;
  }

  private tell(sight: Sight): void {
    if (this.state === "checking") {
      // One picture is enough for later.
      if (sight.type === "screen") this.held = this.held.filter((one) => one.type !== "screen");
      this.held = trimmed([...this.held, sight]);
      return;
    }
    if (sight.type === "screen") this.screen = sight;
    else this.sights = trimmed([...this.sights, sight]);
    for (const viewer of this.viewers) viewer.send(sight);
  }
}

/** The question stays, so somebody who comes late still knows what this is about. */
const trimmed = (sights: Sight[]): Sight[] =>
  sights.length > MOST_SIGHTS ? sights.toSpliced(sights[0]!.type === "asked" ? 1 : 0, 1) : sights;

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
    const wrong = this.misses.filter((miss) => miss.who === who).length;
    // Many wrong tries from elsewhere never lock out somebody with the right code.
    if (wrong >= MISSES_EACH || (wrong && this.misses.length >= MISSES_IN_ALL)) return "too many";
    const typed = typeof code === "string" ? code.slice(0, 8) : "";
    const show = this.shows.get(typed);
    if (show) return show.viewers.size < MOST_VIEWERS ? show : "full";
    // The code of a call that just ended is an honest try.
    if (this.now() - (this.rested.get(typed) ?? -Infinity) < REST_MS) return "over";
    if (!this.misses.some((miss) => miss.who === who && miss.code === typed))
      this.misses.push({ who, code: typed, at: this.now() });
    return "wrong";
  }
}

const BEAT_MS = 20_000;

/** Sends the sights to a page as they happen. A slow connection misses pictures, never words. */
export function watchOver(response: ServerResponse, show: Show): void {
  response.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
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
    description:
      "Give the caller a watch code, so that other people can watch this call on the Trunk Call web page, or stop that. Use it only when the caller asks for a watch code, wants to show this call to somebody, or wants nobody to watch any more.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["on"],
      properties: {
        on: {
          type: "boolean",
          description: "true to give the code or repeat it, false when nobody may watch any more",
        },
      },
    },
  },
};

/**
 * "Watch code" and "stop watching" as they sound in every script: వాచ్ కోడ్, वॉच कोड, வாட்ச் கோட். Only a plain
 * command is understood here, word by word. As soon as there is any other word in it, Prism is asked what they mean.
 */
const WATCH = "(?:watch|vatch|vach(?:ch)?|voch|oyach|ach)";
const CODE = "(?:code|kod(?:u|e\\w*|n[iu]|annu|t[ai])?|kot(?:u|ai)?)";
const FIRST_PART = new RegExp(`^${WATCH}$`);
const SECOND_PART = new RegExp(`^${CODE}$`);
const IN_ONE = new RegExp(`^${WATCH}${CODE}$`);
/** Never "vachchindi", which is Telugu for "it came". */
const WATCHING = /^(?:watching|va(?:ch)?ching|voching|vatching?|oyaching?|aching?|oyachin|achin)$/;
const STOP =
  /^(?:stop|stap|satap|shtap|srropp|cancel|close|end|remove|delete|disable|hide|block|finish|off|oph|aph|klo[zjs]\w*|k(?:ai|e|ya)na?(?:s|ch)[aeiou]l\w*|d[ie]lit\w*|ap(?:andi|u|ey\w*)|tise\w*|muse\w*|radd?(?:u|akk\w*)?|rattu|bandh?a?|khatma?|mita\w*|hata\w*|rok(?:o|ie|na)?|nirutt\w*|nirtt\w*|nillis\w*|muchchi\w*|muchhe|mutu\w*|teged\w*|etutt\w*|ataykk\w*|tha(?:nb|mb|ma)\w*|kadhun|batila?)$/;
const NOT = /^(?:dont|not|never|mat|vaddu|oddu|ventam|venta|beda|nako|nahin?|nathi|na|nai|nei)$/;
/** "Do not cancel" is one word in the south. */
const DO_NOT =
  /.(?:akandi|akudadu|oddu|arut|arutu|atinka|atirkal|abedi|abeda|abaradu|anta|enta)$|..(?:v?addu|aku|alle|ate)$/;
/** In Bengali and Odia "na" after a verb means "do not". */
const EAST = /[\u0980-\u09ff\u0b00-\u0b7f]/;
const YES = /^(?:yes|ok|okay)$/;
/** Not wanted. In Hindi, Bengali, Gujarati and Odia that takes two words. */
const REFUSED =
  /^(?:vaddu|akkar?ledu|ventam|venta|beda|nako|without)$|^(?:nahin?|nathi|mat) (?:chah\w*|joi\w*|do|den|de)$|^(?:lagabe|chai|darakar\w*) (?:na|nahin?|nai|nei)$|^(?:dont|not) (?:want|need|give)$/;
/** They want to hear it, for the first time or again. */
const GIVE =
  /^(?:give|tell|say|send|read|repeat|again|once|need|want|have|get|what|whats|show|hear|bata\w*|dij\w*|de|do|den|dobara|dubara|phir|suna\w*|bol\w*|kya|chahi\w*|chepp\w*|cheb\w*|ivv\w*|kaval\w*|malli|inkosari|marosari|enti|emiti|vinapad\w*|choll\w*|kotu\w*|kutu\w*|marupati\w*|tirumpa|enna|venum|ventum|heli|kodi|beku|matte|innomme|enu|para\w*|taru|venan|vintun|onnukuti|entan|sanga|dya|pahije|hava|punha|parat|kay|apo|kaho|joi\w*|phari\w*|shun|balun|balo|din|dao|chai|lagabe|abar|ki|daso|dio|kuhantu|diantu|darakara?|puni|authare|kana|new|another|fresh|nay[ai]|nav\w{1,3}|kotta|putiya|hosa|natuna?|nua)$/;
/** Small words around it, which are not a question of their own. */
const SMALL =
  /^(?:please|me|my|the|a|an|i|it|is|was|can|could|you|for|to|this|that|call|now|or|of|our|ok|okay|yes|hello|tha(?:i)?n?[nk][ks]?|yu|dhanyava\w*|shukriya|nanri|se|ka|ko|ek|hai|ab|bhi|pl[ie][zjs]h?|krupa\w*|mujhe|mera|na|naku|oka|kuda|dayachesi|dayavi\w*|dayavayi|dayakari|daya|kare|karake|karine|kirapa|inka|ippudu|en|enakku|tayavucheytu|oru|nanna|nanage|enre|enikk|ahe|majha|mala|taka|chhe|maro|mane|amar|amake|mainun|mora|mote|kar|karo|kara|karun|karen|karantu|chey\w*|madi|pannu\w*)$/;
/** Where another part of the sentence begins. */
const JOINS = /^(?:\||and|also|then|aur|mariyu|alage|appuram|mattu|ani|ane|ar|ate|eban)$/;

export type WatchWish = {
  /** "ask": they speak about it, but not in a plain command. */
  want: "open" | "close" | "ask";
  /** The other parts of what they said, as they said them. */
  rest: string;
};

type Piece = { heard: string; start: number; end: number; joins: boolean };

/** The words with their places, and the marks between two parts of a sentence. */
function pieces(words: string): Piece[] {
  const found: Piece[] = [];
  const add = (text: string, start: number) => {
    const heard = englishLetters(text.replace(/[’'"“”]/g, "")).toLowerCase();
    if (text) found.push({ heard, start, end: start + text.length, joins: JOINS.test(heard) });
  };
  const mark = (text: string, start: number) =>
    void found.push({ heard: "|", start, end: start + text.length, joins: true });
  for (const { 0: text, index } of words.matchAll(/[।॥;?!()]+|,(?!\d)|(?:[^\s।॥;?!(),]|,(?=\d))+/gu)) {
    if (/^(?:[।॥;?!(),.:]+|[-–—]+)$/.test(text)) {
      mark(text, index);
      continue;
    }
    const ends = /[.:]*$/.exec(text)![0];
    const word = text.slice(0, text.length - ends.length);
    const hyphen = /^watch[-–—](?=code$)/i.exec(word)?.[0].length ?? 0;
    if (hyphen) add(word.slice(0, hyphen - 1), index);
    add(word.slice(hyphen), index + hyphen);
    if (ends) mark(ends, index + word.length);
  }
  return found;
}

/**
 * What the caller wants with the watch code, if they speak about it. `open` tells whether they have one now, and
 * `asked` whether the operator waits for an answer, so that a "yes" before it counts.
 */
export function watchWish(words: string, open = false, asked = false): WatchWish | null {
  const all = pieces(words);
  const heard = all.map((piece) => piece.heard);
  const joins = (at: number) => all[at]?.joins ?? true;
  const parts: [first: number, last: number][] = [];
  for (let at = 0; at < all.length; at += 1)
    if (!joins(at)) {
      const first = at;
      while (!joins(at + 1)) at += 1;
      parts.push([first, at]);
    }

  /** "Nahin chahie" is a refusal, and its "nahin" does not belong to a stop word. */
  const pair = (at: number) => !joins(at) && !joins(at + 1) && REFUSED.test(`${heard[at]} ${heard[at + 1]}`);
  const plain = (at: number) =>
    (!DO_NOT.test(heard[at]!) && [SMALL, GIVE, STOP, NOT, REFUSED].some((kind) => kind.test(heard[at]!))) ||
    REFUSED.test(heard[at]!);
  const each = ([first, last]: [number, number]) =>
    Array.from({ length: last - first + 1 }, (_, step) => first + step).filter((at) => !joins(at));
  const phrase = (part: [number, number]): { from: number; to: number; named: boolean } | null => {
    const at = each(part).find(
      (one) =>
        IN_ONE.test(heard[one]!) ||
        (FIRST_PART.test(heard[one]!) && !joins(one + 1) && SECOND_PART.test(heard[one + 1]!)),
    );
    if (at !== undefined) return { from: at, to: IN_ONE.test(heard[at]!) ? at : at + 1, named: true };
    const watching = each(part).find((one) => WATCHING.test(heard[one]!));
    return watching === undefined ? null : { from: watching, to: watching, named: false };
  };
  const read = (index: number): { want: WatchWish["want"]; first: number; last: number } | null => {
    const found = phrase(parts[index]!);
    if (!found) return null;
    const [first, end] = parts[index]!;
    let last = end;
    // "Watch code, please" and "watch code. Cancel it." are one command.
    for (const next of parts.slice(index + 1)) {
      if (phrase(next) || !each(next).every(plain) || (asked && each(next).some((at) => YES.test(heard[at]!)))) break;
      last = next[1];
    }
    const others = each([first, last]).filter((at) => at < found.from || at > found.to);
    const stops = others.filter((at) => STOP.test(heard[at]!) && !DO_NOT.test(heard[at]!));
    const mentioned = found.named || open ? { want: "ask" as const, first, last } : null;
    if (!found.named && !stops.length) return null;
    if (!others.every(plain)) return mentioned;
    if (stops.length) {
      /** "Do not stop it" is the opposite, but "I do not want it, stop it" is not. */
      const against = others.some((at) => {
        if (!NOT.test(heard[at]!) || pair(at) || pair(at - 1)) return false;
        const after = stops.some((stop) => stop < at && each([stop, at]).length === at - stop + 1);
        // At the end "na" is only friendly, and in Telugu it means "my".
        if (heard[at] === "na" && !EAST.test(words))
          return after && stops.includes(at - 1) && !joins(at + 1) && at + 1 !== found.from;
        return !REFUSED.test(heard[at]!) || after;
      });
      return against ? mentioned : { want: "close", first, last };
    }
    if (others.some((at) => REFUSED.test(heard[at]!) || pair(at))) return open ? { want: "close", first, last } : null;
    // "Batao na" is only friendly.
    if (others.some((at) => NOT.test(heard[at]!) && heard[at] !== "na")) return mentioned;
    return { want: "open", first, last };
  };
  const found = parts.map((_, index) => read(index)).filter((one) => one !== null);
  const chosen = found.find((one) => one.want === "close") ?? found[0];
  if (!chosen) return null;
  const { want, first, last } = chosen;

  // Only "yes" or "please" came before it.
  const idle = each([0, first - 1]).every(
    (at) =>
      plain(at) &&
      !STOP.test(heard[at]!) &&
      !NOT.test(heard[at]!) &&
      !REFUSED.test(heard[at]!) &&
      !(asked && YES.test(heard[at]!)),
  );
  let end = first - 1;
  while (end >= 0 && joins(end)) end -= 1;
  // The full stop or question mark after it belongs to it.
  if (heard[end + 1] === "|") end += 1;
  let before = idle || end < 0 ? "" : words.slice(0, all[end]!.end).trim();
  // Whoever says stop does not want the code that they asked for before.
  if (want === "close" && before) before = watchWish(before, open, asked)?.rest ?? before;
  const next = all.findIndex((_, at) => at > last && !joins(at));
  return { want, rest: [before, next < 0 ? "" : words.slice(all[next]!.start).trim()].filter(Boolean).join(" ") };
}

const CODE_WORDS: Record<string, [tell: (code: string) => string, next: string]> = {
  en: [
    (code) =>
      `Your watch code is ${code}. Once more: ${code}. Anyone who types it on the Trunk Call web page sees what you ask me to look up. Forms and reminders stay hidden.`,
    "What should I look up?",
  ],
  hi: [
    (code) =>
      `आपका वॉच कोड है ${code}। फिर से सुनिए: ${code}। ट्रंक कॉल के वेब पेज पर यह कोड डालने वाले देख सकेंगे कि आप मुझसे क्या ढूँढने को कहते हैं। फ़ॉर्म और रिमाइंडर छिपे रहेंगे।`,
    "बताइए, क्या देखूँ?",
  ],
  te: [
    (code) =>
      `మీ వాచ్ కోడ్ ${code}. మళ్ళీ చెప్తున్నాను: ${code}. ట్రంక్ కాల్ వెబ్ పేజీలో ఈ కోడ్ టైప్ చేసిన వాళ్ళకి మీరు నన్ను ఏం వెతకమన్నారో కనిపిస్తుంది. ఫారాలు, రిమైండర్లు కనిపించవు.`,
    "చెప్పండి, ఏం చూడాలి?",
  ],
  ta: [
    (code) =>
      `உங்கள் வாட்ச் கோட் ${code}. மறுபடியும் சொல்றேன்: ${code}. டிரங்க் கால் இணையப் பக்கத்தில் இதை டைப் செய்பவர்களுக்கு நீங்கள் என்னைத் தேடச் சொல்வது தெரியும். படிவங்களும் நினைவூட்டல்களும் தெரியாது.`,
    "சொல்லுங்க, என்ன பார்க்கணும்?",
  ],
  kn: [
    (code) =>
      `ನಿಮ್ಮ ವಾಚ್ ಕೋಡ್ ${code}. ಮತ್ತೊಮ್ಮೆ ಹೇಳುತ್ತೇನೆ: ${code}. ಟ್ರಂಕ್ ಕಾಲ್ ವೆಬ್ ಪುಟದಲ್ಲಿ ಈ ಕೋಡ್ ಟೈಪ್ ಮಾಡಿದವರಿಗೆ ನೀವು ನನಗೆ ಏನು ಹುಡುಕಲು ಹೇಳುತ್ತೀರಿ ಎಂಬುದು ಕಾಣುತ್ತದೆ. ಫಾರ್ಮ್‌ಗಳು ಮತ್ತು ರಿಮೈಂಡರ್‌ಗಳು ಕಾಣುವುದಿಲ್ಲ.`,
    "ಹೇಳಿ, ಏನು ನೋಡಲಿ?",
  ],
  ml: [
    (code) =>
      `നിങ്ങളുടെ വാച്ച് കോഡ് ${code}. ഒന്നുകൂടി പറയാം: ${code}. ട്രങ്ക് കോൾ വെബ് പേജിൽ ഈ കോഡ് ടൈപ്പ് ചെയ്യുന്നവർക്ക് നിങ്ങൾ എന്നോട് തിരയാൻ പറയുന്നത് കാണാം. ഫോമുകളും റിമൈൻഡറുകളും കാണില്ല.`,
    "പറയൂ, എന്താണ് നോക്കേണ്ടത്?",
  ],
  mr: [
    (code) =>
      `तुमचा वॉच कोड आहे ${code}. पुन्हा सांगते: ${code}. ट्रंक कॉलच्या वेब पेजवर हा कोड टाकणाऱ्यांना तुम्ही मला काय शोधायला सांगता ते दिसेल. फॉर्म आणि रिमाइंडर दिसणार नाहीत.`,
    "सांगा, काय पाहू?",
  ],
  gu: [
    (code) =>
      `તમારો વૉચ કોડ છે ${code}. ફરીથી સાંભળો: ${code}. ટ્રંક કૉલના વેબ પેજ પર આ કોડ લખનારને દેખાશે કે તમે મને શું શોધવાનું કહો છો. ફોર્મ અને રિમાઇન્ડર દેખાશે નહીં.`,
    "બોલો, શું જોઈ આપું?",
  ],
  bn: [
    (code) =>
      `আপনার ওয়াচ কোড হল ${code}। আবার বলছি: ${code}। ট্রাঙ্ক কলের ওয়েব পেজে যাঁরা এই কোড লিখবেন, তাঁরা দেখতে পাবেন আপনি আমাকে কী খুঁজতে বলছেন। ফর্ম আর রিমাইন্ডার দেখা যাবে না।`,
    "বলুন, কী দেখব?",
  ],
  pa: [
    (code) =>
      `ਤੁਹਾਡਾ ਵਾਚ ਕੋਡ ਹੈ ${code}। ਫਿਰ ਸੁਣੋ: ${code}। ਟਰੰਕ ਕਾਲ ਦੇ ਵੈੱਬ ਪੇਜ 'ਤੇ ਇਹ ਕੋਡ ਭਰਨ ਵਾਲਿਆਂ ਨੂੰ ਦਿਸੇਗਾ ਕਿ ਤੁਸੀਂ ਮੈਨੂੰ ਕੀ ਲੱਭਣ ਲਈ ਕਹਿੰਦੇ ਹੋ। ਫ਼ਾਰਮ ਅਤੇ ਰਿਮਾਈਂਡਰ ਲੁਕੇ ਰਹਿਣਗੇ।`,
    "ਦੱਸੋ, ਕੀ ਦੇਖਾਂ?",
  ],
  od: [
    (code) =>
      `ଆପଣଙ୍କ ୱାଚ୍ କୋଡ୍ ହେଉଛି ${code}। ପୁଣି କହୁଛି: ${code}। ଟ୍ରଙ୍କ କଲ୍‌ର ୱେବ୍ ପେଜରେ ଏହି କୋଡ୍ ଲେଖୁଥିବା ଲୋକେ ଦେଖିପାରିବେ ଆପଣ ମୋତେ କଣ ଖୋଜିବାକୁ କହୁଛନ୍ତି। ଫର୍ମ ଓ ରିମାଇଣ୍ଡର ଦେଖାଯିବ ନାହିଁ।`,
    "କୁହନ୍ତୁ, କଣ ଦେଖିବି?",
  ],
};

/** Read out digit by digit, twice, because nobody can see it. */
export function codeWords(code: string, language: string, free: boolean): string {
  const [tell, next] = CODE_WORDS[language] ?? CODE_WORDS.en!;
  return tell([...code].join(", ")) + (free ? ` ${next}` : "");
}
