import { type ChatRequest, chat } from "../sarvam/chat.ts";
import { findArticle } from "./encyclopedia.ts";
import { distance, englishLetters } from "./letters.ts";
import { sound } from "./sound.ts";

const TASK =
  "Speech recognition wrote down what somebody said on a noisy phone line, and names often come out wrong. Decide which person they most likely mean. If the name as written, or a name that sounds nearly the same, belongs to somebody who is known all over India or the world, give that name in English as Wikipedia writes it. So కరన్ మాస్క్ and హెలన్ మాస్క్ are Elon Musk, and విరాట్ కోయిలీ is Virat Kohli. If it is an ordinary person's name, or you are not sure, answer with the word UNKNOWN. Reply with the name only.";

const plain = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "");
/** Vowels are misheard far more often than consonants. Tamil writes k and g, t and d, p and b alike. */
const bones = (name: string) =>
  sound(plain(name))
    .replace(/[aeiou\s]/g, "")
    .replace(/g/g, "k")
    .replace(/d/g, "t")
    .replace(/b/g, "p");
const wordsOf = (text: string) => text.split(/[^\p{L}\p{M}]+/u).filter((word) => word.length > 2);
const close = (one: string, two: string) => {
  const a = bones(one);
  const b = bones(two);
  return !!a && !!b && distance(a, b) <= Math.floor(Math.max(a.length, b.length) * 0.4);
};

// Repair only the name. The caller may have asked for a birthplace or a date.
const PERSON =
  /^(?:[Ww]ho (?:is|was)|[Tt]ell me about|[Ww]here (?:is|was)|[Ww]hen was|[Hh]ow old (?:is|was)|[Ww]hat (?:is|was) the (?:age|birthplace|date of birth) of) ((?:[A-Z][\p{Script=Latin}.'’-]*)(?: [A-Z][\p{Script=Latin}.'’-]*){0,4})(?: born| from| known for| famous for)?[?!.]*$/u;
const exact = (name: string) =>
  plain(name)
    .toLowerCase()
    .replace(/[^a-z]/g, "");

export type PersonRepair = { name: string; goal: string } | { question: string };

/** Require both names unless the caller gave a distinctive surname alone. */
function plausible(heard: string, said: string, name: string): boolean {
  const [first, ...rest] = name.split(/\s+/);
  const last = rest.at(-1) ?? first!;
  const own = englishLetters(said)
    .split(/[^A-Za-z]+/)
    .filter(Boolean);
  const parts = heard.split(/\s+/);
  if (rest.length) {
    if (parts.length >= 2 && close(parts.at(-1)!, last))
      return parts.length === rest.length + 1 && parts.every((word, i) => close(word, [first!, ...rest][i]!));
    if (own.some((word, i) => close(word, first!) && !!own[i + 1] && close(own[i + 1]!, last))) return true;
  }
  // "Krodinger" may have become "Steven Crowder" during planning. Do not expand short surnames like Kumar.
  return bones(last).length >= 5 && [parts.length === 1 ? heard : "", ...own].some((word) => close(word, last));
}

/**
 * "Who is Krodinger?" A famous name that was misheard finds a stranger or nothing at all. A model may say
 * who was meant, but code lets it through only if the name sounds alike and an encyclopedia has that person.
 */
export async function repairPerson(
  said: string,
  goal: string,
  signal?: AbortSignal,
  ask: (request: ChatRequest) => Promise<{ text: string }> = chat,
  article: typeof findArticle = findArticle,
): Promise<PersonRepair | null> {
  const heard = PERSON.exec(goal.trim())?.[1]?.replace(/\.$/, "");
  if (!heard) return null;
  const limit = AbortSignal.timeout(3500);
  const bounded = signal ? AbortSignal.any([signal, limit]) : limit;
  bounded.throwIfAborted();
  const { text } = await ask({
    model: "sarvam-105b-conversations",
    messages: [
      { role: "system", content: TASK },
      { role: "user", content: said.slice(0, 300) },
    ],
    temperature: 0,
    maxTokens: 40,
    timeoutMs: 2500,
    retries: 0,
    signal: bounded,
  });
  const name = text.trim().replace(/[."]+$/g, "");
  if (!/^[\p{Script=Latin}\p{M} .'-]{3,60}$/u.test(name) || /unknown/i.test(name)) return null;
  if (!exact(name) || exact(name) === exact(heard)) return null;
  const clarify = { question: "Could you say their full name again, or what they are known for?" };
  if (!plausible(heard, said, name)) return clarify;
  bounded.throwIfAborted();
  const found = await article(name, bounded);
  const title = found?.title.replace(/ - Wikipedia$/, "").replace(/\s*\(.*\)$/, "") ?? "";
  if (exact(title) !== exact(name)) return clarify;
  return { name: title, goal: goal.replace(heard, title) };
}

/** For callers that only need a verified spelling. */
export async function knownName(...args: Parameters<typeof repairPerson>): Promise<string | null> {
  const repair = await repairPerson(...args);
  return repair && "name" in repair ? repair.name : null;
}

/** Whether these words name the place, in any script, well enough for the caller to object. */
export function namesPlace(words: string, name: string, district: string): boolean {
  const own = wordsOf(englishLetters(words));
  const phrases = own.flatMap((word, at) => [word, `${word}${own[at + 1] ?? ""}`]);
  return phrases.some(
    (one) =>
      distance(sound(one), sound(name)) <= 1 ||
      (bones(one).length > 2 && bones(one).startsWith(bones(district.split(" ").at(-1) ?? district))),
  );
}
