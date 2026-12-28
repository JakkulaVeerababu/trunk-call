import { budget } from "./budget.ts";
import { languageById, MAX_RINGS_PER_DAY } from "./config.ts";
import { ConnectEngine } from "./connect-engine.ts";
import { ConnectLine } from "./connect-line.ts";
import { checkCondition } from "./connect-lookup.ts";
import { ConnectStore } from "./connect-store.ts";
import { dailyDials } from "./dial-limit.ts";
import { currentMeter, Meter } from "./meter.ts";
import { canRingPhones, ringPhone } from "./phone.ts";
import { hasApiKey } from "./sarvam/http.ts";
import { toCaller, toEnglish } from "./sarvam/text.ts";

export const connectFile = new URL("../data/connect.sqlite", import.meta.url);

/** A separate opt-in for an approved telephone deployment. The website has no
 * callback route, no enrolment route and no credentials for this database. */
export function startConnect() {
  if (process.env.NODE_TEST_CONTEXT || process.env.CONNECT_ENABLED !== "1" || !(Number(process.env.PHONE_PORT) > 0))
    return;
  if (!process.env.CONNECT_KEY || !canRingPhones() || !hasApiKey()) {
    console.error("Connect is disabled. Check the phone configuration privately.");
    return;
  }
  try {
    const store = new ConnectStore(connectFile, process.env.CONNECT_KEY);
    store.report();
    const line = new ConnectLine(store);
    const engine = new ConnectEngine(store, {
      now: Date.now,
      translationReady: (paise) => budget.canStart(paise / 100),
      ready: (phone, paise) =>
        phone.replace(/\D/g, "").slice(-10) !== process.env.VOICE_NUMBER?.replace(/\D/g, "").slice(-10) &&
        canRingPhones() &&
        dailyDials.available(MAX_RINGS_PER_DAY) &&
        budget.canStart(paise / 100),
      check: checkCondition,
      translate: async (text, from, to) => {
        const meter = new Meter();
        meter.limit(2, () => {});
        return currentMeter.run(meter, async () => {
          const english = await toEnglish(text, languageById(from));
          if (!english.trim() || english.length > 400) throw Error("Cannot translate");
          return toCaller(english, languageById(to), "formal");
        });
      },
      dial: ringPhone,
    });
    setInterval(() => {
      void engine.tick().catch(() => console.error("Connect queue unavailable."));
    }, 6000).unref();
    return { line, engine };
  } catch {
    console.error("Connect is disabled. Check its database and key privately.");
    return;
  }
}
