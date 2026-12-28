import { createHmac } from "node:crypto";
import { mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { PhoneReply } from "./phone.ts";
import { isoDay } from "./when.ts";

export interface PhoneEnd {
  interaction_id?: unknown;
  deployment_id?: unknown;
  start_datetime?: unknown;
  end_datetime?: unknown;
  attempt_id?: unknown;
  webhook_config?: unknown;
  user_phone_number?: unknown;
  duration?: unknown;
  interaction_transcript?: unknown;
  status?: unknown;
  direction?: unknown;
}

const copy = {
  en: [
    "Trunk Call can cover one return to this number if you call again within fifteen minutes and hang up silently in under twelve seconds. Your carrier may charge. Say yes once to agree, or no.",
    "Hang up now. For one return, call again within fifteen minutes and hang up without speaking before twelve seconds. To cancel, say cancel missed call returns.",
    "No missed call return is scheduled.",
    "Sponsored returns are unavailable. Please try again later.",
  ],
  te: [
    "పదిహేను నిమిషాల్లో మళ్లీ కాల్ చేసి మాట్లాడకుండా పన్నెండు సెకన్లలోపు పెట్టేస్తే, ట్రంక్ కాల్ ఖర్చుతో ఇదే నంబరుకు ఒక్కసారి కాల్ చేస్తాం. మీ నెట్‌వర్క్ ఛార్జీలు ఉండొచ్చు. సరే అయితే అవును ఒక్కసారి అనండి. లేదంటే వద్దు అనండి.",
    "ఇప్పుడు పెట్టేయండి. పదిహేను నిమిషాల్లో తిరిగి కాల్ చేసి మాట్లాడకుండా పన్నెండు సెకన్లలోపు పెట్టేయండి. రద్దు చేయాలంటే మిస్డ్ కాల్ రద్దు చేయి అనండి.",
    "మిస్డ్ కాల్ తిరిగి చేయము.",
    "ప్రస్తుతం స్పాన్సర్ కాల్ అందుబాటులో లేదు.",
  ],
  hi: [
    "पंद्रह मिनट में दोबारा कॉल करके बिना बोले बारह सेकंड से पहले रख दें तो ट्रंक कॉल के खर्च पर इसी नंबर पर एक बार कॉल करेंगे। आपके नेटवर्क का शुल्क लग सकता है। मंज़ूर है तो हाँ एक बार कहें, वरना नहीं।",
    "अब फ़ोन रख दें। पंद्रह मिनट में दोबारा कॉल करके बिना बोले बारह सेकंड से पहले रख दें। रद्द करने के लिए मिस्ड कॉल बंद करो कहें।",
    "मिस्ड कॉल पर वापस कॉल नहीं करेंगे।",
    "अभी प्रायोजित कॉल उपलब्ध नहीं है।",
  ],
} as const;

const clean = (s: string) =>
  s
    .normalize("NFC")
    .replace(/[\u200c\u200d]/gu, "")
    .toLowerCase()
    .replace(/[,.!।]+/gu, " ")
    .trim()
    .replace(/\s+/gu, " ");
const request =
  /^(?:enable missed call returns?|sponsored (?:missed call|callback)|మిస్డ్ కాల్ (?:ఆన్ చేయి|ప్రారంభించు)|मिस्ड कॉल चालू करो)$/u;
const cancel =
  /^(?:(?:cancel|stop|disable) (?:missed call returns?|sponsored callback)|మిస్డ్ కాల్ (?:రద్దు చేయి|ఆఫ్ చేయి)|मिस्ड कॉल बंद करो)$/u;
const agree = /^(?:yes (?:just )?(?:once|one time|one call)|అవును ఒక్కసారి|हाँ एक बार|हां एक बार)$/u;
const validId = (id: unknown): id is string => typeof id === "string" && /^[a-z0-9_.:/-]{1,180}$/i.test(id);
function instant(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?(?:Z|\+00:00)$/u.test(value))
    return NaN;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 19) === value.slice(0, 19) ? ms : NaN;
}

type Permission = {
  id: string;
  lang: keyof typeof copy;
  stage: "ask" | "verify" | "ready" | "waiting";
  until: number;
  after?: number;
  deployment?: string;
};

/** Only the provider's final, original user turns can validate consent.
 * A translated yes can drop the rest of a refusal. */
function confirmed(turns: unknown[], language: keyof typeof copy): boolean {
  const speakers = turns.filter((turn) => (turn as { role?: string })?.role === "user") as {
    text?: unknown;
    indic_text?: unknown;
    en_text?: unknown;
  }[];
  return (
    speakers.length === 2 &&
    speakers.every((turn, index) => {
      const original = [turn.indic_text, turn.text].filter((s) => s != null && s !== "");
      // The inbound API can supply English alone for an English call.
      if (!original.length && language === "en") original.push(turn.en_text);
      const expected = index === 0 ? request : agree;
      return original.length > 0 && original.every((s) => typeof s === "string" && expected.test(clean(s)));
    })
  );
}

/** A single-use in-memory permission. Reboots forget consent, but not spent
 * attempts. Persist only keyed identifiers, the day and reservation time. */
export class SponsoredReturns {
  private permissions = new Map<string, Permission>();
  private db?: DatabaseSync;
  private readonly ready: () => boolean;
  private readonly path: URL | ":memory:";
  private readonly secret: string;
  private readonly daily: number;
  private readonly caller: number;
  private readonly now: () => number;

  constructor(
    ready: () => boolean,
    env: NodeJS.ProcessEnv = process.env,
    path: URL | ":memory:" = process.env.NODE_TEST_CONTEXT
      ? ":memory:"
      : new URL("../data/sponsored-returns.sqlite", import.meta.url),
    now = Date.now,
  ) {
    this.ready = ready;
    this.path = path;
    this.secret = env.SPONSORED_MISSED_CALLS === "1" ? (env.PHONE_SECRET ?? "") : "";
    this.daily = Number(env.SPONSORED_DAILY_LIMIT ?? "3");
    this.caller = Number(env.SPONSORED_CALLER_LIMIT ?? "1");
    this.now = now;
  }

  get active(): number {
    let n = 0;
    for (const v of this.permissions.values()) if (v.stage === "ask" && v.until > this.now()) n++;
    return n;
  }

  sweep() {
    for (const [key, p] of this.permissions) if (p.until <= this.now()) this.permissions.delete(key);
  }

  private key(value: string) {
    return createHmac("sha256", this.secret)
      .update("trunk.call.sponsor/" + value)
      .digest("hex");
  }

  /** A single write statement makes the caller, cooldown, replay and total
   * limits atomic even if another process tries at the same time. */
  private slot(number: string, id?: string) {
    if (
      this.secret.length < 20 ||
      !this.ready() ||
      ![this.daily, this.caller].every((n) => Number.isSafeInteger(n) && n > 0)
    )
      return false;
    try {
      if (!this.db) {
        if (this.path !== ":memory:") mkdirSync(new URL(".", this.path), { recursive: true });
        const db = new DatabaseSync(this.path);
        db.exec(
          "PRAGMA busy_timeout=500; CREATE TABLE IF NOT EXISTS returns_log(event TEXT PRIMARY KEY, day TEXT, caller TEXT, at INTEGER)",
        );
        this.db = db;
      }
      const now = this.now(),
        day = isoDay(now),
        key = this.key("caller:" + number);
      this.db.prepare("DELETE FROM returns_log WHERE at<?").run(now - 2 * 86_400_000);
      const conditions =
        " (SELECT COUNT(*) FROM returns_log WHERE day=?) < ? AND (SELECT COUNT(*) FROM returns_log WHERE day=? AND caller=?) < ? AND NOT EXISTS(SELECT 1 FROM returns_log WHERE caller=? AND at>?)";
      const values = [day, this.daily, day, key, this.caller, key, now - 3_600_000];
      if (!id) return !!this.db.prepare("SELECT 1 WHERE" + conditions).get(...values);
      return (
        this.db
          .prepare("INSERT OR IGNORE INTO returns_log SELECT ?,?,?,? WHERE" + conditions)
          .run(this.key("event:" + id), day, key, now, ...values).changes === 1
      );
    } catch {
      return false;
    }
  }

  close() {
    this.db?.close();
    this.db = undefined;
    this.permissions.clear();
  }

  handles(id: string, number: string | null, words: string) {
    if (request.test(clean(words)) || cancel.test(clean(words))) return true;
    return (!!number && this.permissions.has(number)) || [...this.permissions.values()].some((p) => p.id === id);
  }

  turn(
    id: string,
    number: string | null,
    words: string,
    language: string,
    allowed: boolean,
    available: boolean,
  ): PhoneReply | null {
    const entry = [...this.permissions].find(([, p]) => p.id === id);
    const lang = entry?.[1].lang ?? (language === "te" || language === "hi" ? language : "en");
    const reply = (n: 0 | 1 | 2 | 3): PhoneReply => ({ say: copy[lang][n], status: n === 0 ? "listening" : "ended" });
    const text = clean(words);
    if (entry && entry[0] !== number) {
      this.permissions.delete(entry[0]);
      return reply(2);
    }
    const p = number ? this.permissions.get(number) : undefined;
    if (number) this.permissions.delete(number); // New speech also cancels a pending silent return.
    if (cancel.test(text)) return reply(2);
    const start = request.test(text);
    if (!start && !entry) return null;
    if (!allowed || !number || !validId(id) || !this.slot(number)) return reply(3);
    const now = this.now();
    if (p?.id === id) {
      if (p.until <= now || p.stage === "ready" || p.stage === "waiting") return reply(2);
      if (start && p.stage === "ask") {
        this.permissions.set(number, p);
        return reply(0);
      }
      if (!agree.test(text)) return reply(2);
      this.permissions.set(number, { ...p, stage: "verify" });
      return reply(1);
    }
    if (!available || this.permissions.size >= 256) return reply(3);
    this.permissions.set(number, { id, lang, stage: "ask", until: now + 120_000 });
    return reply(0);
  }

  async ended(
    body: PhoneEnd,
    number: string,
    delay: number,
    eligible: () => boolean,
    dial: (lang: string) => Promise<boolean>,
  ) {
    const p = this.permissions.get(number);
    if (!p) return;
    const id = body.interaction_id,
      turns = body.interaction_transcript;
    const now = this.now(),
      start = instant(body.start_datetime),
      end = instant(body.end_datetime);
    const deployment = validId(body.deployment_id) ? body.deployment_id : undefined;
    const timed = start > 0 && end >= start && end <= now && typeof body.duration === "number" && body.duration > 0;
    this.permissions.delete(number);
    if (
      !validId(id) ||
      p.until <= this.now() ||
      !(body.status === "connected" || (body.status === undefined && deployment && timed)) ||
      (body.direction !== undefined && body.direction !== "inbound") ||
      body.attempt_id ||
      (body.webhook_config as { metadata?: unknown })?.metadata ||
      !eligible() ||
      !Array.isArray(turns) ||
      !turns.length ||
      !turns.every((t) => t?.role === "user" || t?.role === "agent")
    )
      return;
    if (id === p.id) {
      if (p.stage === "verify" && confirmed(turns, p.lang))
        this.permissions.set(number, { ...p, stage: "ready", after: now, deployment, until: now + 15 * 60_000 });
      return;
    }
    if (
      p.stage !== "ready" ||
      p.deployment !== deployment ||
      !timed ||
      p.after === undefined ||
      start <= p.after ||
      typeof body.duration !== "number" ||
      !(body.duration > 0 && body.duration < 12) ||
      !turns.every((t) => t.role === "agent")
    )
      return;
    p.stage = "waiting";
    this.permissions.set(number, p);
    await new Promise((resolve) => setTimeout(resolve, delay));
    if (this.permissions.get(number) !== p) return;
    this.permissions.delete(number);
    if (p.until <= this.now() || !eligible() || !this.slot(number, id)) return;
    return dial(p.lang);
  }
}
