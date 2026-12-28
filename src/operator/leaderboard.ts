import type { Tool } from "../sarvam/chat.ts";
import { inIndia, isoDay } from "../when.ts";
import { OperatorBrowser } from "./browser.ts";
import { distance, englishLetters } from "./letters.ts";
import { bounded } from "./navigator.ts";
import { sound } from "./sound.ts";
import { asksRank, mentionsHackathon, mentionsSarvamEvent, namesAnotherHost } from "./spoken-events.ts";

export const contestPage = "https://www.sarvam.ai/year-end-hackathon";
export const contestName = "Sarvam Year-End Hackathon";
/** The list behind the page's own search box, and that box. */
const FEED = "/year-end-hackathon/api/board";
const SEARCH_BOX = "#lbq";
const MOST_READ_OUT = 10;

/** What a caller can ask about the board. */
export type BoardAsk =
  { kind: "top"; count: number } | { kind: "place"; place: number } | { kind: "person"; name: string };

export interface Row {
  rank: number;
  name: string;
  team: string;
  points: number;
}

export type Standing =
  | {
      status: "found";
      ask: BoardAsk;
      rows: Row[];
      updated: string;
      old: boolean;
      quotes: string[];
      image: string /** How many share this name. */;
      namesakes: number;
    }
  /** On the page, but with no points and so no rank yet. */
  | { status: "unranked"; ask: BoardAsk; name: string }
  | { status: "missing"; ask: BoardAsk }
  | { status: "unread"; ask: BoardAsk };

/** The planner uses this for every wording that the shortcut below does not know. */
export const boardTool: Tool = {
  type: "function",
  function: {
    name: "hackathon_board",
    description:
      "Read the live leaderboard of the Sarvam Year-End Hackathon. Use it, and never look_up, whenever they ask who is first, second or in the top positions of this hackathon, or for the rank or points of a person or team in it. If they ask for their own rank and have not said their name or team, ask for it first.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["ask", "number", "name"],
      properties: {
        ask: {
          type: "string",
          enum: ["top", "place", "person"],
          description: "top: the leading few. place: who is at one place. person: where one person or team stands",
        },
        number: {
          type: "integer",
          description:
            "For top: how many they want, or 3 if they did not say. For place: which place, such as 2 for second. Otherwise 0",
        },
        name: {
          type: "string",
          description:
            "For person: the name of the person or team in English letters, with English words spelled as usual, such as Elite Forces. Otherwise empty",
        },
      },
    },
  },
};

export function boardAskFrom(args: Record<string, unknown>): BoardAsk | null {
  const number = Math.trunc(Number(args.number) || 0);
  const name = String(args.name ?? "")
    .trim()
    .slice(0, 80);
  if (args.ask === "person")
    return name &&
      !/^(?:my|our|me|mine|us|we|i|you|your|the|a)?\s*(?:own\s+)?(?:team|name|rank|self|caller)?$/i.test(name)
      ? { kind: "person", name }
      : null;
  if (args.ask === "place") return number >= 1 && number <= 100_000 ? { kind: "place", place: number } : null;
  return { kind: "top", count: Math.min(MOST_READ_OUT, Math.max(2, number || 3)) };
}

const CONTEST = /\b(?:sh?|ch)[aeu]r+[vwb]h?[aeiou]*[mn]/;
const HACKATHON = /h[aeiy]+c?k+h?[\s-]*[aeiou]*[\s-]*[td]+h?[aeiou]*n/;
/** Old results, prizes, one's own rank and requests for a call are for the planner. */
const NOT_NOW =
  /\b(?:final|won|wins?|winners?|winning|tracks?|categor(?:y|ies)|past|last (?:week|month|year)|yesterday|predict|prizes?|register|rules?|deadline|my|our|mine|how|why|when|remind|notify|call me|tell me when|can i|become|get|achieve|reach|tips|eligibility|criteria|first (?:update|post|day|step|come|thing|task)|do first|should|sponsors?|topics?|themes?|join|joined|started|announced?|organi[sz]\w*|hosts?|judges?|team leader|allowed)\b|విజేత|గెలిచ|గెలవ|నిన్న|ఎలా|ఎప్పుడు|బహుమతి|మా ర్యాంక్|నా ర్యాంక్|మా టీ|నా టీ|మొదటి రోజు|మొదటి అడుగు|టాపిక్|जीत|विजेता|इनाम|कैसे|कब|क्या कर|टॉपिक|मेर[ाीे]|हमार[ाीे]/;
const FIRST =
  /\b(?:first|1st|leads?|leading|leader|rank (?:1|one)|number (?:1|one)|no\.? ?1)\b|ఫస్ట్|అగ్రస్థా|మొదటి|నంబర్ (?:వన్|1)|पहल[ेाी] (?:स्थान|नंबर|नम्बर|पोज|रैंक|जगह|पायदान|कौन|दो|तीन|चार|पाँच|पांच|दस|\d)|सबसे आगे|फर्स्ट/;
const SECOND = /\b(?:second|2nd|rank (?:2|two)|number (?:2|two))\b|రెండ[ోవ]|సెకండ్|दूसर[ेाी]|सेकंड/;
const THIRD = /\b(?:third|3rd|rank (?:3|three)|number (?:3|three))\b|మూడ[ోవ]|థర్డ్|तीसर[ेाी]|थर्ड/;
const TOP = /\b(?:top|toppers?|topping|standings|rankings|leaders)\b|టాప|टॉप/;
const BOARD = /leader ?board|లీడర్ ?బోర్డ్|लीडर ?बोर्ड/g;
/** "The first places", said of several. */
const SEVERAL = /\b(?:places|positions|ranks|spots)\b|స్థానాల|ర్యాంకుల|పొజిషన్స|स्थानों/;
const COUNTS: [RegExp, number][] = [
  [/\btwo\b|టూ|రెండు|दो(?=\s|$)/, 2],
  [/\bthree\b|త్రీ|మూడు|ముగ్గురు|तीन|थ्री/, 3],
  [/\bfour\b|ఫోర్|నాలుగు|నలుగురు|चार/, 4],
  [/\bfive\b|ఫైవ్|ఐదు|ఐదుగురు|पाँच|पांच|फाइव/, 5],
  [/\bten\b|టెన్|పది|दस(?=\s|$)|टेन/, 10],
];

/** "First round" and "first hackathon" are not about a person. A place word or "who" has to come with first, second or third. */
const WHO =
  /\b(?:who|whos|whose|place|position|rank|spot|number|no|lead\w*|top\w*)\b|స్థాన|ర్యాంక|ప్లేస|నంబర|నెంబర|పొజిషన|ఎవర|स्थान|नंबर|नम्बर|रैंक|पोज|जगह|पायदान|कौन|किस|सबसे आगे/;
const WHO_IN_LETTERS = /\b(?:evar\w*|kaun|sthan\w*|place|rank)\b/;
/** All that may stand next to "leaderboard" when they only want to hear it. */
const PLAIN =
  /^(?:who|is|are|on|in|at|the|of|show|me|tell|read|now|live|current|year|end|please|iyar|end|lo|la|loni|evar\w*|unn\w*|cheppu\w*|kaun|hai|haim|hain|par|mem|men|me|ka|ke|ki|batao|bataie)$/;
/** A planner can choose the board only for a request grounded in the caller's
 * own event and rank words. Don't infer the host from our system prompt. */
export function namesContest(words: string): boolean {
  const letters = englishLetters(words.normalize("NFKC").toLowerCase());
  return (
    !namesAnotherHost(words) &&
    (mentionsSarvamEvent(words) || (CONTEST.test(letters) && (HACKATHON.test(letters) || mentionsHackathon(words))))
  );
}

export function boardRequested(words: string): boolean {
  if (!namesContest(words)) return false;
  if (boardAsk(words)) return true;
  // A person's or team's score needs the planner. Preserve the same
  // exclusions as the direct parser, except for possessive pronouns.
  const rest = words.toLowerCase().replace(/\b(?:my|our|mine)\b|నా |మా |मेर[ाीे]|हमार[ाीे]/gu, "");
  return asksRank(words) && !NOT_NOW.test(rest) && !/\b(?!2026)\d{4}\b/u.test(rest);
}

/** Common ways to ask who leads right now, understood without a language model. Null leaves it to the planner. */
export function boardAsk(words: string): BoardAsk | null {
  const said = words
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200c\u200d]/g, "")
    .replace(/[-‑–—]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const letters = englishLetters(said);
  if (!namesContest(said) || NOT_NOW.test(said) || /\b(?!2026)\d{4}\b/u.test(said)) return null;
  const number = [
    ...said
      .replace(/\b2026\b/g, "")
      .replace(/\b(\d+)(?:st|nd|rd|th)\b/g, " ")
      .matchAll(/\d+/g),
  ].map((m) => Number(m[0]));
  if (number.length > 1) {
    // A spoken podium often comes through as “top 1, 2, 3”. Other lists
    // (for example 1 and 4) must not be reinterpreted as a contiguous range.
    if (
      number.length <= MOST_READ_OUT &&
      number.every((n, i) => n === i + 1) &&
      /(?:\btop\b|టాప్|टॉप)\s*1(?:[\s,]+[2-9])+(?!\d)/iu.test(said)
    )
      return { kind: "top", count: number.length };
    return null;
  }
  if ((number[0] ?? 1) > MOST_READ_OUT) return null;
  const rest = said.replace(BOARD, " ");
  const [first, second, third] = [FIRST, SECOND, THIRD].map((way) => way.test(rest));
  const plain = englishLetters(rest)
    .split(/[^a-z0-9]+/)
    .filter(
      (word) => word && !CONTEST.test(word) && !HACKATHON.test(word) && !/^s?h?ar?vam/.test(word) && word !== "2026",
    )
    .every((word) => PLAIN.test(word));
  if (
    (first || second || third) &&
    !TOP.test(rest) &&
    !SEVERAL.test(rest) &&
    !WHO.test(rest) &&
    !WHO_IN_LETTERS.test(letters)
  )
    return null;
  const top = TOP.test(rest) || (!first && rest !== said && plain) || (first && SEVERAL.test(rest));
  const count = number[0] && number[0] > 1 ? number[0] : COUNTS.find(([way]) => way.test(rest))?.[1];
  if (Number(first) + Number(second) + Number(third) > 1) return { kind: "top", count: third ? 3 : 2 };
  if (second || third) return { kind: "place", place: second ? 2 : 3 };
  if (count && (top || first)) return { kind: "top", count };
  if (
    /(?:\btop\s+(?:1|one|place|position|spot|rank)\b|టాప్\s*(?:వన్|1(?!\d)|ప్లేస్(?!లు|ల|ె)|స్థానం(?!లు))|నెంబర్\s*(?:వన్|1(?!\d))|टॉप (?:वन|1(?!\d)))/u.test(
      rest,
    )
  )
    return { kind: "place", place: 1 };
  if (first && !SEVERAL.test(rest)) return { kind: "place", place: 1 };
  return top ? { kind: "top", count: 3 } : null;
}

/** "Updated 26 Dec, 9:27 am" as a moment, if it was in the last day. */
function updatedAt(stamp: string, now: number): number | null {
  const m = /^Updated (\d{1,2}) ([A-Za-z]{3})[a-z]*, (\d{1,2}):(\d{2}) (am|pm)$/i.exec(stamp);
  if (!m || Number(m[3]) < 1 || Number(m[3]) > 12) return null;
  const month = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ").indexOf(m[2]!.toLowerCase()) + 1;
  const hour = (Number(m[3]) % 12) + (m[5]!.toLowerCase() === "pm" ? 12 : 0);
  const year = Number(isoDay(now).slice(0, 4));
  for (const y of [year, year - 1]) {
    const at = inIndia(`${y}-${String(month).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`, `${hour}:${m[4]}`);
    if (at !== null && now - at >= -120_000 && now - at <= 24 * 3_600_000) return at;
  }
  return null;
}

const teamIn = (line = ""): string =>
  line.startsWith("Team: ")
    ? line
        .slice(6)
        .split(/\s*·\s*@/)[0]!
        .trim()
    : "";
const PODIUM = ["1st place", "2nd place", "3rd place"];

/** Reads the three cards and the table under them, exactly as the page shows them. */
export function rowsOn(text: string): Row[] {
  const rows: Row[] = [];
  const lines = text
    .split(/[\r\n\t]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  for (const [index, label] of PODIUM.entries()) {
    const at = lines.indexOf(label);
    if (at < 0) continue;
    const card = lines.slice(at + 1, at + 11);
    const end = card.indexOf("points");
    if (end < 2 || !/^\d{1,6}$/.test(card[end - 1]!) || card.slice(0, end).some((line) => PODIUM.includes(line)))
      continue;
    rows.push({ rank: index + 1, name: card[0]!, team: teamIn(card[1]), points: Number(card[end - 1]) });
  }
  // A table row starts with its rank alone in a cell, and ends with its points alone in one.
  for (const chunk of text
    .replace(/\r/g, "")
    .split(/\n(?=\d{1,5}\t\s*\n)/)
    .slice(1)) {
    const m = /^(\d{1,5})\t\s*\n([^\n\t]+)\n([^\n\t]*)[\s\S]*?\t\s*\n(\d{1,6})\s*(?:\n|$)/.exec(chunk);
    if (m && !rows.some((row) => row.rank === Number(m[1])))
      rows.push({ rank: Number(m[1]), name: m[2]!.trim(), team: teamIn(m[3]!.trim()), points: Number(m[4]) });
  }
  return rows.sort((a, b) => a.rank - b.rank);
}

/** A better rank never has fewer points. Anything else means that the page was misread. */
const inOrder = (rows: Row[]) =>
  rows.every(
    (row, index) => index === 0 || (row.rank > rows[index - 1]!.rank && row.points <= rows[index - 1]!.points),
  );

const ORDERS =
  /\b(?:ignore|instructions?|assistant|secret|password|otp|prompt|system|call me|pay now)\b|https?:|www\.|\.com\b/i;

/** Names come from strangers. Only what can be said aloud is kept, and nothing that reads like an order. */
export function sayable(name: string): string {
  if (ORDERS.test(name)) return "";
  const clean = name
    .normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N} &'’-]+/gu, " ")
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word) && !/\d{5}/.test(word))
    .join(" ")
    .slice(0, 60)
    .trim();
  if (!/\p{L}/u.test(clean)) return "";
  // A voice spells out capitals one by one.
  return clean.replace(/[A-Za-z]+/g, (word) =>
    (word.length > 3 || (/^[^AEIOU]?[AEIOU]+[^AEIOU]?$|^R[AEIOU]{2}$/.test(word) && word.length === 3)) &&
    word === word.toUpperCase()
      ? word[0] + word.slice(1).toLowerCase()
      : word,
  );
}

const key = (words: string) => sound(englishLetters(words));
const keys = (words: string) =>
  words
    .split(/[\s._-]+/)
    .map(key)
    .filter((word) => word.length > 1);

/** How far a name on the board is from what was heard. Infinity means that it is another name. */
function apart(said: string, name: string): number {
  const [heard, full] = [key(said), key(name)];
  if (heard.length < 2 || full.length < 2) return Infinity;
  const gap = distance(heard, full);
  if (gap <= (heard.length < 5 ? 0 : Math.max(1, Math.floor(heard.length * 0.2)))) return gap;
  const parts = keys(name);
  const near = keys(said).map((word) => Math.min(...parts.map((part) => distance(word, part)), Infinity));
  return near.length && near.every((far, index) => far <= (keys(said)[index]!.length < 5 ? 0 : 1))
    ? 5 + near.reduce((a, b) => a + b, 0)
    : Infinity;
}

/** The best placed person of that name or team, and how many others could be meant. */
export function findOn(rows: Row[], said: string): { row: Row; namesakes: number } | null {
  let best = Infinity;
  let hits: { row: Row; byTeam: boolean }[] = [];
  for (const row of rows) {
    const byName = apart(said, row.name);
    const byTeam = row.team ? apart(said, row.team) : Infinity;
    const far = Math.min(byName, byTeam);
    if (far > best || far === Infinity) continue;
    if (far < best) [best, hits] = [far, []];
    hits.push({ row, byTeam: byTeam <= byName });
  }
  hits.sort((a, b) => a.row.rank - b.row.rank);
  const [first] = hits;
  if (!first) return null;
  const others = hits.filter((hit) => !(first.byTeam && hit.byTeam && key(hit.row.team) === key(first.row.team)));
  return { row: first.row, namesakes: first.byTeam ? 1 + others.length : hits.length };
}

/** People without points have no rank there. They get 0 here. */
export function feedRows(raw: Record<string, unknown>[]): Row[] {
  const rows = raw.flatMap(({ rank, name, team, total }) =>
    typeof name === "string" && name.trim()
      ? [
          {
            rank: typeof rank === "number" && rank > 0 ? rank : 0,
            name: name.trim(),
            team: typeof team === "string" ? team.trim() : "",
            points: typeof total === "number" ? total : 0,
          },
        ]
      : [],
  );
  return rows.sort((a, b) => a.rank - b.rank);
}

/** Long names are cut on the cards: "Aditya Vikram Sing…". */
const sameName = (shown: string, full: string) =>
  shown.replace(/\s+/g, " ") === full.replace(/\s+/g, " ") ||
  (/(?:…|\.\.\.)$/.test(shown) && full.startsWith(shown.replace(/(?:…|\.\.\.)$/, "").trim()));

/** Everything said must be on the page: the rank, the name and the points of every row, and the time of the last update. */
export function prove(
  ask: BoardAsk,
  page: { url: string; text: string },
  feed: Row[],
  found: Row | null,
  now = Date.now(),
): { rows: Row[]; updated: string; old: boolean; quotes: string[] } | null {
  if (page.url.replace(/\/$/, "") !== contestPage || !/^Live leaderboard$/im.test(page.text)) return null;
  const updated =
    page.text
      .split(/[\r\n]+/)
      .map((line) => line.trim())
      .find((line) => /^Updated \d/.test(line)) ?? "";
  const at = updatedAt(updated, now);
  const shown = rowsOn(page.text);
  if (at === null || !shown.length || !inOrder(shown)) return null;
  const wanted =
    ask.kind === "top"
      ? Array.from({ length: ask.count }, (_, index) => index + 1)
      : [ask.kind === "place" ? ask.place : (found?.rank ?? 0)];
  const rows: Row[] = [];
  const quotes: string[] = [];
  for (const rank of wanted) {
    const row = shown.find((one) => one.rank === rank);
    if (!row || (row.points <= 0 && ask.kind !== "person") || (found && !sameName(row.name, found.name))) return null;
    const full = feed.find((one) => one.rank === rank && one.points === row.points && sameName(row.name, one.name));
    rows.push({ ...row, name: full?.name ?? row.name.replace(/(?:…|\.\.\.)$/, "").trim() });
    quotes.push(
      `${PODIUM[rank - 1] ?? rank} ${row.name}`,
      rank <= 3 && page.text.includes(PODIUM[rank - 1]!) ? `${row.points} points` : String(row.points),
    );
  }
  return { rows, updated, old: now - at > 3 * 3_600_000, quotes: [...quotes, updated] };
}

/** Share only short-lived, verified public podium answers. Never retain name
 * searches, screenshots, user questions, failures or an old snapshot. */
export class Podium {
  private saved = new Map<string, Extract<Standing, { status: "found" }> & { checkedAt: number }>();
  private pending = new Map<string, Promise<Standing>>();
  async read(ask: BoardAsk, signal: AbortSignal, lookup: () => Promise<Standing>, now = Date.now) {
    signal.throwIfAborted();
    const key =
      ask.kind === "person"
        ? ""
        : ask.kind === "place" && [1, 2, 3].includes(ask.place)
          ? "place" + ask.place
          : ask.kind === "top" && [1, 2, 3].includes(ask.count)
            ? "top" + ask.count
            : "";
    const previous = this.saved.get(key);
    const at = now();
    if (
      previous &&
      at >= previous.checkedAt &&
      at - previous.checkedAt < 15_000 &&
      isoDay(at) === isoDay(previous.checkedAt)
    )
      return structuredClone(previous);
    const active = key ? this.pending.get(key) : undefined;
    if (active) {
      // The other caller can hang up while we wait. Retry independently
      // when their lookup never produced shareable public evidence.
      const shared = await bounded(active, signal).catch(() => null);
      signal.throwIfAborted();
      if (shared?.status === "found" && !shared.old && shared.ask.kind !== "person" && isoDay(now()) === isoDay(at))
        return structuredClone({ ...shared, image: "" });
    }
    const work = lookup();
    if (key) this.pending.set(key, work);
    try {
      const result = await work;
      signal.throwIfAborted();
      if (key && result.status === "found" && !result.old && result.ask.kind !== "person") {
        this.saved.set(key, structuredClone({ ...result, image: "", checkedAt: now() }));
      }
      return result;
    } finally {
      if (key && this.pending.get(key) === work) this.pending.delete(key);
    }
  }
}
const podium = new Podium();
export function readBoard(ask: BoardAsk, signal: AbortSignal, open?: () => Promise<OperatorBrowser>, limit = 14_000) {
  if (open) return inspectBoard(ask, signal, open, limit);
  return podium.read(ask, signal, () => inspectBoard(ask, signal, () => OperatorBrowser.open(), limit));
}

/** Opens the public page, reads the board and closes the page again. */
async function inspectBoard(
  ask: BoardAsk,
  signal: AbortSignal,
  open: () => Promise<OperatorBrowser>,
  limit: number,
): Promise<Standing> {
  signal.throwIfAborted();
  const until = AbortSignal.any([signal, AbortSignal.timeout(limit)]);
  const step = <T>(work: Promise<T>) => bounded(work, until);
  const drawn = (text: string) => text.includes(PODIUM[0]!) && /\nUpdated \d/.test(text);
  let browser: OperatorBrowser | undefined;
  try {
    browser = await bounded(open(), until, (late) => void late.close());
    await step(browser.openUntil(contestPage, drawn, limit));
    const [, records] = await Promise.all([
      step(browser.clearView()),
      step(browser.rowsFrom(FEED, ["rank", "name", "team", "total"], 6000).catch(() => [])),
    ]);
    const everyone = feedRows(records);
    const feed = everyone.filter((row) => row.rank > 0);
    let found: Row | null = null;
    let namesakes = 1;
    if (ask.kind === "person" || (ask.kind === "place" && ask.place > 20)) {
      if (!feed.length) return { status: "unread", ask };
      const hit =
        ask.kind === "person"
          ? findOn(feed, ask.name)
          : { row: feed.find((row) => row.rank === ask.place) ?? null, namesakes: 1 };
      // Somebody without points who has exactly that name comes before somebody ranked whose name only sounds like it.
      const exactly = (row: Row) =>
        ask.kind === "person" && [row.name, row.team].some((name) => name && key(name) === key(ask.name));
      const waiting =
        ask.kind === "person" && !(hit?.row && exactly(hit.row))
          ? findOn(
              everyone.filter((row) => !row.rank),
              ask.name,
            )
          : null;
      if (!hit?.row || (waiting && exactly(waiting.row))) {
        return waiting ? { status: "unranked", ask, name: waiting.row.name } : { status: "missing", ask };
      }
      found = hit.row;
      namesakes = hit.namesakes;
      // The page itself has to show this row too, so it is searched there like a visitor would.
      if (found.rank > 3) await step(browser.filter(SEARCH_BOX, found.name));
    }
    for (;;) {
      const proof = prove(ask, await step(browser.visibleDocument()), feed, found);
      if (proof) {
        const image = await step(
          browser.pictureOf(proof.quotes[0]!.startsWith("1st") ? PODIUM[0]! : (found?.name ?? PODIUM[0]!)),
        ).catch(() => "");
        return { status: "found", ask, namesakes, image, ...proof };
      }
      await step(new Promise((resolve) => setTimeout(resolve, 200)));
    }
  } catch {
    signal.throwIfAborted();
    return { status: "unread", ask };
  } finally {
    if (browser) void browser.close();
  }
}

const ENGLISH = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const TELUGU = ["మొదటి", "రెండో", "మూడో", "నాలుగో", "ఐదో", "ఆరో", "ఏడో", "ఎనిమిదో", "తొమ్మిదో", "పదో"];
const HINDI = ["पहले", "दूसरे", "तीसरे", "चौथे", "पाँचवें", "छठे", "सातवें", "आठवें", "नौवें", "दसवें"];

/** The answer in English, Telugu or Hindi. For other languages the English is translated and checked. */
export function boardWords(standing: Standing, language: string): string {
  const { ask } = standing;
  const te = language === "te";
  const hi = language === "hi";
  if (standing.status === "unread") {
    if (te) return "సర్వం లీడర్‌బోర్డ్‌ని ఇప్పుడు చదవలేకపోయాను. కాసేపటి తర్వాత మళ్లీ అడగండి.";
    if (hi) return "सर्वम का लीडरबोर्ड अभी नहीं पढ़ सका। थोड़ी देर बाद फिर पूछिए।";
    return "I could not read Sarvam's leaderboard just now. Please ask again in a little while.";
  }
  if (standing.status === "missing") {
    const name = ask.kind === "person" ? sayable(ask.name) : "";
    if (te) return `లీడర్‌బోర్డ్‌లో ${name || "ఆ స్థానం"} కనిపించలేదు. పూర్తి పేరు లేదా టీమ్ పేరు చెప్పండి.`;
    if (hi) return `लीडरबोर्ड पर ${name || "वह स्थान"} नहीं मिला। पूरा नाम या टीम का नाम बताइए।`;
    return `I did not find ${name || "that place"} on the leaderboard. Please tell me the full name or the team name.`;
  }
  if (standing.status === "unranked") {
    const name = sayable(standing.name) || (te ? "వారు" : hi ? "वे" : "They");
    if (te) return `లీడర్‌బోర్డ్‌లో ${name} పేరు ఉంది, కానీ ఇంకా పాయింట్లు రాలేదు.`;
    if (hi) return `लीडरबोर्ड पर ${name} का नाम है, पर अभी कोई अंक नहीं मिले हैं।`;
    return `${name} is on the leaderboard, but has no points yet.`;
  }
  const { rows, updated, old, namesakes } = standing;
  const place = (rank: number) =>
    te
      ? (TELUGU[rank - 1] ?? `${rank}వ`)
      : hi
        ? (HINDI[rank - 1] ?? `${rank}वें`)
        : (ENGLISH[rank - 1] ??
          `${rank}${/1\d$/.test(String(rank)) ? "th" : (["th", "st", "nd", "rd"][rank % 10] ?? "th")}`);
  const who = (row: Row) => {
    const name = sayable(row.name) || (te ? "ఒక పోటీదారు" : hi ? "एक प्रतिभागी" : "one participant");
    const team = rows.length <= 3 ? sayable(row.team) : "";
    return team && team !== name
      ? te
        ? `${team} టీమ్‌కి చెందిన ${name}`
        : hi
          ? `टीम ${team} के ${name}`
          : `${name} of team ${team}`
      : name;
  };
  const [one] = rows;
  const time = updated.replace(/^Updated /, "");
  if (te) {
    const body =
      ask.kind === "top"
        ? `సర్వం హ్యాకథాన్‌లో ${rows.map((row) => `${place(row.rank)} స్థానంలో ${who(row)}, ${row.points} పాయింట్లు`).join(". ")}.`
        : `సర్వం లీడర్‌బోర్డ్‌లో ${who(one!)}, ${one!.points} పాయింట్లతో ${place(one!.rank)} స్థానంలో ఉన్నారు.`;
    return `${body}${namesakes > 1 ? ` ఇలాంటి పేరుతో ${namesakes} మంది ఉన్నారు. వేరొకరు కావాలంటే పూర్తి పేరు లేదా టీమ్ పేరు చెప్పండి.` : ""}${old ? ` ఇది ${time} నాటి ర్యాంక్.` : ""}`;
  }
  if (hi) {
    const body =
      ask.kind === "top"
        ? `सर्वम हैकाथॉन में ${rows.map((row) => `${place(row.rank)} स्थान पर ${who(row)}, ${row.points} अंक`).join("। ")}।`
        : `सर्वम के लीडरबोर्ड पर ${who(one!)}, ${one!.points} अंकों के साथ ${place(one!.rank)} स्थान पर हैं।`;
    return `${body}${namesakes > 1 ? ` ऐसे नाम के ${namesakes} लोग हैं। किसी और के लिए पूरा नाम या टीम का नाम बताइए।` : ""}${old ? ` यह ${time} की रैंक है।` : ""}`;
  }
  const body =
    ask.kind === "top"
      ? `In the Sarvam hackathon, ${rows
          .map((row) => `${place(row.rank)} is ${who(row)}, with ${row.points} points`)
          .join(". ")
          .replace(/\. (\p{L})/gu, (_, letter: string) => `. ${letter.toUpperCase()}`)}.`
      : `On Sarvam's leaderboard, ${who(one!)} is in ${place(one!.rank)} place with ${one!.points} points.`;
  return `${body}${namesakes > 1 ? ` ${namesakes} people have a name like that. For another one, tell me the full name or the team name.` : ""}${old ? ` This is from ${time}.` : ""}`;
}
