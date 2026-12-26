import { sarvamPost } from "./http.ts";

/** Asks Sarvam Prism several yes/no questions about one situation. Returns P(yes) for each. */
export async function yesNo<K extends string>(
  state: string,
  questions: Record<K, { ask: string; yes?: string; no?: string }>,
  { timeoutMs = 12_000, retries = 2 }: { timeoutMs?: number; retries?: number } = {},
): Promise<Record<K, number>> {
  const response = await sarvamPost<{ answers: Record<string, { noul?: number }> }>(
    "/v2/systemone",
    {
      model: "sarvam-prism",
      state,
      questions: Object.fromEntries(
        Object.entries<{ ask: string; yes?: string; no?: string }>(questions).map(([id, question]) => [
          id,
          {
            type: "noul",
            instructions: question.ask,
            ...(question.yes && question.no ? { criteria: { true: question.yes, false: question.no } } : {}),
          },
        ]),
      ),
    },
    { timeoutMs, retries },
  );
  const result = {} as Record<K, number>;
  for (const id of Object.keys(questions) as K[]) {
    const probability = response.answers[id]?.noul;
    if (typeof probability !== "number") throw new Error(`Prism gave no answer for "${id}"`);
    result[id] = probability;
  }
  return result;
}
