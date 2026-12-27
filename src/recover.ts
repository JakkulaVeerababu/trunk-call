import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { type Comparison, validComparison } from "./operator/markets.ts";

const clean = (words: string) =>
  words
    .trim()
    .normalize("NFC")
    .toLowerCase()
    .replace(/[.!?।]+$/gu, "")
    .replace(/[०-९౦-౯]/gu, (x) => String(x.charCodeAt(0) - (x >= "౦" ? 0xc66 : 0x966)))
    .replace(/\s+/g, " ");
const save = /^(?:save my (?:place|comparison)|save this comparison|ఈ పోలిక దాచు|పోలిక దాచండి|तुलना सहेजें|मेरी तुलना सेव करो)$/u;
const resume =
  /^(?:resume (?:my )?(?:comparison|farm plan)|పోలిక కొనసాగించు|పోలిక కొనసాగించండి|तुलना जारी रखो|तुलना फिर शुरू करें)(?:[,:]? (.*))?$/u;
const remove = /^(?:forget (?:my )?(?:saved )?comparison|పోలిక మర్చిపో|तुलना हटा दो)$/u;
const ttl = 600_000;
type Held = { ends: number; digest: Buffer; attempts: number; draft: Comparison };
export type Restore = { say: string } | { draft: Comparison };

/** Per-process, ten-minute, single-use drafts. No quote, identity document, buyer,
 * private task, voice recording, alert or prior consent is carried into the next call. */
export class Recovery {
  private entries = new Map<string, Held>();
  private prompts = new Map<string, { ends: number; key: string }>();
  private key = randomBytes(32);
  private now: () => number;
  constructor(now = Date.now) {
    this.now = now;
  }
  private tag(input: string) {
    return createHmac("sha256", this.key).update(input).digest("hex");
  }
  private digest(owner: string, code: string) {
    return createHmac("sha256", this.key)
      .update("comparison/" + owner + "/" + code)
      .digest();
  }
  private clear(key: string) {
    this.entries.delete(key);
    for (const [id, p] of this.prompts) if (p.key === key) this.prompts.delete(id);
  }
  sweep() {
    const now = this.now();
    for (const [k, v] of this.entries) if (v.ends <= now) this.entries.delete(k);
    for (const [k, v] of this.prompts) if (v.ends <= now) this.prompts.delete(k);
  }
  close(id: string) {
    this.prompts.delete(id);
  }
  saving(words: string) {
    return save.test(clean(words));
  }
  handles(id: string, text: string) {
    const w = clean(text);
    // Keep a repeated or late standalone code away from the general model even after a prompt expires.
    return (
      this.prompts.has(id) ||
      save.test(w) ||
      resume.test(w) ||
      remove.test(w) ||
      /^\d{8}$/.test(w.replace(/[\s,-]/g, ""))
    );
  }
  turn(id: string, number: string | null, words: string, lang: string, current?: Comparison): Restore {
    this.sweep();
    const prompt = this.prompts.get(id);
    this.prompts.delete(id);
    const say = (en: string, te: string, hi: string) => ({ say: lang === "te" ? te : lang === "hi" ? hi : en });
    const fail = say(
      "I couldn't open that comparison. Use the original phone and a valid recovery code.",
      "పోలిక తెరవలేకపోయాను. అదే ఫోన్, సరైన కోడ్ వాడండి.",
      "तुलना नहीं खुली। वही फ़ोन और सही कोड इस्तेमाल करें।",
    );
    if (!id || !number || !/^\+91[6-9]\d{9}$/.test(number)) return fail;
    const key = this.tag(number),
      text = clean(words);
    if (prompt && prompt.key !== key) return fail;
    if (remove.test(text)) {
      this.clear(key);
      return say("Saved comparison cleared.", "దాచిన పోలిక తొలగించాను.", "सहेजी तुलना हटा दी।");
    }
    if (!prompt && save.test(text)) {
      if (!current || !validComparison(current) || (this.entries.size >= 2000 && !this.entries.has(key)))
        return say("Start a market comparison first.", "ముందుగా మార్కెట్ ధరలు పోల్చండి.", "पहले मंडियों की तुलना करें।");
      const code = String(randomInt(10_000_000, 100_000_000));
      const draft: Comparison = {
        quantityKg: current.quantityKg,
        item: current.item,
        grade: current.grade,
        markets: current.markets.map(({ name, district, state, transport, commissionPct, spoilagePct }) => ({
          name,
          district,
          state,
          transport,
          commissionPct,
          spoilagePct,
        })),
      };
      this.clear(key);
      this.entries.set(key, { ends: this.now() + ttl, digest: this.digest(key, code), draft, attempts: 0 });
      const digits = [...code].join(", ");
      return say(
        "Market inputs saved for ten minutes. Call on this phone, say resume comparison, then give this code in private. " +
          digits +
          ". Again, " +
          digits +
          ".",
        "పది నిమిషాలు వివరాలు దాచాను. ఇదే ఫోన్ నుంచి పోలిక కొనసాగించు అని చెప్పి, ఈ కోడ్ ఒంటరిగా చెప్పండి. " + digits + ". మళ్ళీ, " + digits + ".",
        "दस मिनट तक जानकारी सहेजी। इसी फ़ोन से तुलना जारी रखो बोलें, फिर अकेले में यह कोड दें। " +
          digits +
          "। फिर से, " +
          digits +
          "।",
      );
    }
    const match = resume.exec(text);
    if (!prompt && !match) return fail;
    if (!prompt && !match?.[1]) {
      if (this.prompts.size >= 2000) return fail;
      this.prompts.set(id, { ends: this.now() + 60_000, key });
      return say(
        "Say your eight recovery digits in private. I'll check prices again. Never give a bank code.",
        "ఎనిమిది అంకెల కోడ్ ఒంటరిగా చెప్పండి. ధరలు మళ్ళీ చూస్తాను. బ్యాంక్ కోడ్ వద్దు.",
        "आठ अंकों का कोड अकेले में बोलें। भाव फिर जाँचूँगी। बैंक का कोड न दें।",
      );
    }
    const code = (match?.[1] ?? text).replace(/[\s,-]/g, "");
    // They paused in the middle of the code.
    if (prompt && !match && /^\d{1,7}$/.test(code)) {
      this.prompts.set(id, prompt);
      return say("Please say all eight digits together.", "ఎనిమిది అంకెలు కలిపి చెప్పండి.", "आठों अंक एक साथ बोलिए।");
    }
    const held = this.entries.get(key);
    if (!held || !/^\d{8}$/.test(code) || !timingSafeEqual(held.digest, this.digest(key, code))) {
      if (held && ++held.attempts >= 5) this.clear(key);
      return fail;
    }
    this.clear(key);
    return { draft: held.draft };
  }
}
