import { type ChatRequest, chat } from "../sarvam/chat.ts";
import { personIn } from "../sarvam/scout.ts";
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
const close = (one: string, two: string) =>
  distance(bones(one), bones(two)) <= Math.ceil(Math.max(bones(one).length, bones(two).length) * 0.4);
const wordsOf = (text: string) => text.split(/[^\p{L}\p{M}]+/u).filter((word) => word.length > 2);
/** Only this and nothing more. An age, an office or a village in the question would get lost. */
const WHO_IS = /^who (?:is|was) [^,;:()?]+\??$/i;

/**
 * "Who is Krodinger?" A famous name that was misheard finds a stranger or nothing at all. A model may say
 * who was meant, but code lets it through only if the name sounds alike and an encyclopedia has that person.
 */
export async function knownName(
  said: string,
  goal: string,
  signal?: AbortSignal,
  ask: (request: ChatRequest) => Promise<{ text: string }> = chat,
  article: typeof findArticle = findArticle,
): Promise<string | null> {
  const heard = personIn(goal);
  if (!heard.length || !WHO_IS.test(goal.trim()) || /\band\b/i.test(goal)) return null;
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
    ...(signal ? { signal } : {}),
  });
  const name = text.trim().replace(/[."]+$/g, "");
  if (!/^[\p{Script=Latin}\p{M} .'-]{3,60}$/u.test(name) || /unknown/i.test(name)) return null;
  const parts = wordsOf(name);
  const last = parts.at(-1);
  if (!last || heard.every((part) => parts.some((one) => sound(plain(one)) === sound(part)))) return null;
  // The planner may have written "Krodinger" as Steven Crowder. Only what the caller said counts.
  const own = wordsOf(englishLetters(said));
  const spoken = heard.filter((part) => own.some((word) => close(word, part)));
  // One word can be a last name alone. Of a longer name every part must fit, or any Reddy would be any other.
  const fits =
    spoken.length > 1
      ? spoken.every((part) => parts.some((one) => close(part, one)))
      : [...spoken, ...own.filter((word) => word.length > 3)].some((word) => close(word, last));
  if (!fits) return null;
  const found = await article(name, signal);
  const title = found?.title.replace(/ - Wikipedia$/, "").replace(/\s*\(.*\)$/, "") ?? "";
  const known = wordsOf(title);
  // "Komatireddy Venkat Reddy" is somebody else than Venkat Reddy.
  const same =
    known.length === parts.length &&
    parts.every((part) => known.some((one) => sound(plain(one)) === sound(plain(part))));
  return same ? title : null;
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
