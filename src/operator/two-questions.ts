import { yesNo } from "../sarvam/prism.ts";
import type { Judge } from "./gate.ts";

const START = "(?<![\\p{L}\\p{M}])";
const END = "(?![\\p{L}\\p{M}])";
/** Where people join two questions, in all 11 languages. */
const JOINER = new RegExp(
  `[,.;?!।]+\\s+|\\b(?:and|also|plus)\\b|${START}(?:${[
    "और|तथा|एवं|साथ ही|आणि|तसेच",
    "ఇంకా|మరియు|అలాగే|అట్లాగే|మరి",
    "மற்றும்|மேலும்|அப்புறம்|அதோட",
    "ಮತ್ತು|ಹಾಗೂ|ಹಾಗೆಯೇ|ಇನ್ನು|ಮತ್ತೆ",
    "പിന്നെ|കൂടാതെ|മാത്രമല്ല",
    "અને|તથા|તેમજ|વળી",
    "আর|এবং|আরও",
    "ਅਤੇ|ਤੇ|ਨਾਲ ਹੀ",
    "ଏବଂ|ଆଉ|ପୁଣି",
  ].join("|")})${END}`,
  "giu",
);
const LEAST_WORDS = 3;
const MOST_PLACES = 5;
const wordsIn = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
const EDGES = /^[\s,.;?!।]+|[\s,;।]+$/gu;

/** Every place where a sentence may turn into another question. */
export function halves(said: string): [first: string, second: string][] {
  const words = said.normalize("NFC");
  const found: [string, string][] = [];
  for (const join of words.matchAll(JOINER)) {
    const first = words.slice(0, join.index).replace(EDGES, "");
    const second = words
      .slice(join.index)
      .replace(new RegExp(`^(?:${JOINER.source}|\\s)+`, "iu"), "")
      .replace(EDGES, "");
    if (wordsIn(first) < LEAST_WORDS || wordsIn(second) < LEAST_WORDS) continue;
    if (!found.some(([, known]) => known === second)) found.push([first, second]);
  }
  return found.slice(0, MOST_PLACES);
}

/**
 * The model sometimes takes two questions for one, and then only the first is looked up. Code finds the places
 * where the sentence may be cut, and Prism says whether what follows is a question of its own. In doubt it is not.
 */
export async function twoQuestions(said: string, judge: Judge = yesNo): Promise<[string, string] | null> {
  const places = halves(said);
  const sure = await Promise.all(
    places.map(([first, second]) =>
      judge(
        `A caller said on the phone: ${said}\nFirst part: ${first}\nSecond part: ${second}`,
        {
          own: {
            ask: "Is the second part a whole request of its own, on another subject than the first part?",
            yes: "Each part asks for something else, and needs another web page: rain and a scheme, a train and a price, a person and a hospital",
            no: "The second part adds a detail, a place, a reason, a wish or polite words to the first one, or asks more about the same scheme, train, person, place or price",
          },
          asks: {
            ask: "Does the first part alone already ask for a fact that has to be looked up?",
            yes: "It is a question or a request, such as whether it rains, what something costs or who somebody is",
            no: "It is a greeting, a name, a place, a story or a reason, and the request itself only comes in the second part",
          },
        },
        { timeoutMs: 1500, retries: 0 },
      )
        // In 37 sentences a greeting got 0.04 here, and the weakest real question 0.24.
        .then(({ own, asks }) => (asks >= 0.15 ? own : 0))
        .catch(() => 0),
    ),
  );
  const best = Math.max(0, ...sure);
  return best >= 0.7 ? places[sure.indexOf(best)]! : null;
}
