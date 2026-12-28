import { type ChatRequest, chat } from "../sarvam/chat.ts";
import { personIn } from "../sarvam/scout.ts";
import { findArticle } from "./encyclopedia.ts";
import { distance, englishLetters } from "./letters.ts";
import { sound } from "./sound.ts";

const TASK =
  "Speech recognition wrote down what somebody said on a noisy phone line, and names often come out wrong. Decide which person they most likely mean. If the name as written, or a name that sounds nearly the same, belongs to somebody who is known all over India or the world, give that name in English as Wikipedia writes it. So కరన్ మాస్క్ and హెలన్ మాస్క్ are Elon Musk, and విరాట్ కోయిలీ is Virat Kohli. If it is an ordinary person's name, or you are not sure, answer with the word UNKNOWN. Reply with the name only.";

const plain = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "");
/** Vowels are misheard far more often than consonants. */
const bones = (name: string) => sound(plain(name)).replace(/[aeiou\s]/g, "");
const close = (one: string, two: string) =>
  distance(bones(one), bones(two)) <= Math.ceil(Math.max(bones(one).length, bones(two).length) * 0.4);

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
  const heard = personIn(goal).join(" ");
  if (!heard) return null;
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
  if (sound(plain(name)) === sound(heard)) return null;
  // "Krodinger" is only the last name of Erwin Schrödinger. The planner may have written it as Crowder,
  // so the caller's own words count as well.
  const parts = name.split(/\s+/);
  const [last] = parts.slice(-1);
  const own = englishLetters(said)
    .split(/[^\p{L}]+/u)
    .filter((word) => word.length > 3);
  const pairs = own.map((word, at) => `${word} ${own[at + 1] ?? ""}`.trim());
  if (![heard, ...pairs].some((one) => close(one, name)) && ![heard, ...own].some((one) => close(one, last!)))
    return null;
  const found = await article(name, signal);
  const title = found?.title.replace(/ - Wikipedia$/, "").replace(/\s*\(.*\)$/, "") ?? "";
  return sound(plain(title)).includes(sound(plain(last!))) ? title : null;
}
