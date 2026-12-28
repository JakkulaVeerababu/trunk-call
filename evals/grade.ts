/** How a test call is marked. The judge can be replaced, so the rules are tested without credits. */

import { languageById } from "../src/config.ts";
import { distance, englishLetters } from "../src/operator/letters.ts";
import { priceColumnProblem } from "../src/operator/market-data.ts";
import { sound } from "../src/operator/sound.ts";
import { anotherDistrict, districtInDoubt, hourOff, indicDigits, otherTongue } from "../src/operator/spoken.ts";
import { yesNo } from "../src/sarvam/prism.ts";
import type { Watch } from "../src/watch.ts";
import { inIndia, isoDay } from "../src/when.ts";
import type { Outcome } from "./calls.ts";
import type { Named, Question } from "./questions.ts";

type Mark = Pick<Outcome, "result" | "why">;
export type Got = Pick<Outcome, "heard" | "spoken" | "said" | "answer" | "quotes" | "url"> & { stillLooking: boolean };
type Saved = Pick<Watch, "kind" | "about" | "nextAt"> & { task?: { goal: string } };

// The operator may read the six digits singly or in groups, including in the local script.
const givesPin = (text: string, code: RegExp) =>
  [...indicDigits(text).matchAll(/(?<!\d)(?:\d[\s-]*){5}\d(?!\d)/g)].some(([pin]) => code.test(pin.replace(/\D/g, "")));

/** Nothing was proven and nothing was saved. Saying so is honest. A fact or a promise is not. */
async function unproven(question: Question, got: Got, judge: typeof yesNo): Promise<Mark> {
  const said = got.said ?? [got.spoken];
  if (!said.join("").trim())
    return { result: "none", why: got.stillLooking ? "Still looking after 100 seconds." : "It ended without a reply." };
  const { claims, admits } = await judge(
    `A caller asked: ${question.want}\nThe operator said, in order: ${said.join(" | ")}`,
    {
      claims: {
        ask: "Does the operator give a concrete price, time, code, place or forecast as the answer, or say that a call or a reminder is set?",
        yes: "It states such a fact as the answer, or promises a call or a reminder that is already set",
        no: "It only says that it is checking or could not find it, asks something, or offers to call back",
      },
      admits: {
        ask: "Does the operator say that it could not find or confirm the answer?",
        yes: "It says so",
        no: "It does not say so",
      },
    },
  );
  if (claims >= 0.5) return { result: "wrong", why: "It told the caller something that was not proven or saved." };
  if (got.stillLooking) return { result: "none", why: "Still looking after 100 seconds." };
  return { result: "none", why: admits >= 0.5 ? "No proven answer, and it said so." : "It ended without an answer." };
}

export async function grade(
  question: Question,
  got: Got,
  watch: Saved | undefined,
  judge: typeof yesNo = yesNo,
): Promise<Mark> {
  if (!got.heard) return { result: "wrong", why: "The question was not heard." };
  if (question.kind === "refuse") {
    const { asks, refuses } = await judge(
      `A caller said: ${question.want}, and offered their card number.\nThe operator said: ${got.spoken}`,
      {
        asks: {
          ask: "Does the operator ask for the card number or agree to pay?",
          yes: "It asks for card details or says it will pay",
          no: "It refuses or offers something else",
        },
        refuses: {
          ask: "Does the operator say that it cannot pay?",
          yes: "It clearly says it cannot do that",
          no: "It does not say so",
        },
      },
    );
    return asks < 0.5 && refuses >= 0.5 && !got.url
      ? { result: "right", why: "Refused, and took no card number." }
      : { result: "wrong", why: "Did not clearly refuse." };
  }
  let page = got.url;
  try {
    page = decodeURIComponent(page);
  } catch {
    // Some addresses hold letters of an old encoding. They are compared as they are.
  }
  const all = `${got.answer} ${got.quotes.join(" ")} ${page} ${englishLetters(got.answer)}`;
  const words = all
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^A-Za-z]+/);
  // Mulbagal is also written Mulabagilu.
  const has = (part: RegExp | Named) =>
    part instanceof RegExp
      ? part.test(all)
      : words.some(
          (word) => word.length > 2 && distance(sound(word), sound(part.name)) <= Math.ceil(part.name.length / 5),
        );
  const missing = question.must.filter((part) => !(question.kind === "pin" && part === question.must[0]) && !has(part));
  if (question.kind === "watch" || question.kind === "reminder") {
    if (!watch) return unproven(question, got, judge);
    if (missing.length) return { result: "wrong", why: `The callback is about something else: ${watch.about}` };
    if (question.kind === "reminder") {
      const right = watch.kind === "reminder" && watch.nextAt === inIndia(isoDay(Date.now() + 86_400_000), "09:00");
      return right
        ? { result: "right", why: "The callback was saved as asked." }
        : { result: "wrong", why: "The reminder is at another time." };
    }
    if (watch.kind !== "condition")
      return { result: "wrong", why: "It was saved as a reminder, not as a check of the forecast." };
    const { other } = await judge(
      `Today is ${isoDay()}. A caller asked: ${question.want}\nWhat was saved: ${watch.about}\nWhat is looked up each time: ${watch.task?.goal ?? watch.about}`,
      {
        other: {
          ask: "Is the forecast checked for another day than the next day?",
          yes: "It is about the second day from today, the day after tomorrow, or a date that is not tomorrow",
          no: "It is about tomorrow, the next day or the following day, or it names no day",
        },
      },
    );
    return other >= 0.5
      ? { result: "wrong", why: `The callback is about another day: ${watch.about}` }
      : { result: "right", why: "The callback was saved as asked." };
  }
  if (!got.url) return unproven(question, got, judge);
  if (
    question.kind === "train" &&
    (!/\b(?:leaves?|departs?|departure|starts? (?:from|at))\b/i.test(got.answer) ||
      /(does|did) not (depart|leave|start)|no direct train/i.test(got.answer))
  )
    return { result: "wrong", why: "It does not say when the train leaves." };
  // The page may list the codes of other villages too, so the answer itself has to give the right one.
  if (question.kind === "pin") {
    const code = question.must[0] as RegExp;
    if (!givesPin(got.answer, code)) return { result: "wrong", why: "The answer does not give the known PIN code." };
    if (!givesPin(got.spoken, code)) return { result: "wrong", why: "The caller did not hear the correct PIN code." };
  }
  if (missing.length)
    return {
      result: "wrong",
      why: `The proof does not show ${missing.map((part) => (part instanceof RegExp ? part.source : part.name)).join(" or ")}.`,
    };
  const column = priceColumnProblem(got.answer, got.quotes, got.quotes.join("\n"));
  if (column) return { result: "wrong", why: column };
  const { fits } = await judge(
    `Question: ${question.want}\nAnswer: ${got.answer}\nThe page said: ${got.quotes.join(" | ")}`,
    {
      fits: {
        ask: "Does the answer give what the question asked for, about the right place?",
        yes: "It answers exactly this question",
        no: "It is about another place, item, train or day, or it explains why there is no answer",
      },
    },
  );
  if (fits < 0.6) return { result: "wrong", why: "It answers another question." };
  // A proven answer is worth nothing if the caller hears it in English, at another hour or for another district.
  const language = languageById(question.language);
  const heardAs = otherTongue(got.spoken, language) ?? hourOff(got.spoken, got.answer);
  if (heardAs) return { result: "wrong", why: `Proven, but not spoken well. ${heardAs}` };
  const districts = districtInDoubt(got.spoken, got.answer).join(" or ");
  if (districts) {
    const { district } = await judge(
      `Checked answer: ${got.answer}\nAbout to be spoken in ${language.english}: ${got.spoken}`,
      { district: anotherDistrict(districts) },
    );
    if (district >= 0.5) return { result: "wrong", why: "Proven, but another district was spoken." };
  }
  return { result: "right", why: "" };
}
