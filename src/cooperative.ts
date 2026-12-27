import { existsSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { DeskCalls, type DeskMessage } from "./cooperative-calls.ts";
import { Cooperative, DeskError, deskPath } from "./cooperative-store.ts";

let instance: Cooperative | undefined;
function store() {
  if (instance) return instance;
  if (!existsSync(deskPath)) throw new DeskError("No cooperative has been set up on this server yet.", 503);
  return (instance = new Cooperative(deskPath));
}
export function cooperativeAction(token: string, input: unknown) {
  if (typeof input === "object" && input && "action" in input && input.action === "pass") {
    const { number, consent } = input as Record<string, unknown>;
    if (typeof number !== "string") throw new DeskError("Enter a mobile number.");
    return store().issuePass(token, number, consent);
  }
  return store().action(token, input);
}

export function truckCount(pin: string, now: number): number | null {
  if (!/^\d{6}$/.test(pin)) return null;
  try {
    return store().truckCount(pin, now);
  } catch {
    return null;
  }
}

// Phone and web run under different OS accounts. The phone process has no
// direct access to the cooperative's private database.
export async function publicTrucks(pin: string, now: number): Promise<number | null> {
  if (!/^\d{6}$/.test(pin)) return null;
  if (process.env.TRUNK_BULLETIN_WEB !== "1") return truckCount(pin, now);
  try {
    const reply = await fetch("http://127.0.0.1:8080/internal/trucks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin }),
      redirect: "error",
      signal: AbortSignal.timeout(1500),
    });
    if (!reply.ok) return null;
    const { count } = (await reply.json()) as { count: unknown };
    return typeof count === "number" && Number.isSafeInteger(count) && count >= 0 ? count : null;
  } catch {
    return null;
  }
}

let deskCalls: DeskCalls | undefined;
export function deskTurn(message: DeskMessage) {
  try {
    return (deskCalls ??= new DeskCalls(store())).turn(message);
  } catch {
    return { say: "Private desk unavailable. Check with your organiser.", status: "ended" } as const;
  }
}

const attempts = new Map<string, { until: number; count: number }>();
export async function cooperativeRoute(
  req: IncomingMessage,
  res: ServerResponse,
  who: string,
  sameOrigin: boolean,
  execute = cooperativeAction,
) {
  const reply = (status: number, data: object) =>
    void res
      .writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      })
      .end(JSON.stringify(data));
  if (!sameOrigin || req.method !== "POST" || req.headers["content-type"]?.split(";")[0] !== "application/json")
    return reply(403, { problem: "Open this page on Trunk Call." });
  const now = Date.now();
  for (const [key, row] of attempts) if (row.until <= now) attempts.delete(key);
  const hit = attempts.get(who) ?? { until: now + 60000, count: 0 };
  if (++hit.count > 100 || (!attempts.has(who) && attempts.size >= 2048))
    return reply(429, { problem: "Please try again in a minute." });
  attempts.set(who, hit);
  const token = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization ?? "")?.[1];
  if (!token) return reply(401, { problem: "Enter your private access code." });
  let body: unknown;
  try {
    const parts: Buffer[] = [];
    let length = 0;
    for await (const chunk of req as AsyncIterable<Buffer>) {
      if ((length += chunk.length) > 4096) return reply(413, { problem: "Shorten this entry." });
      parts.push(chunk);
    }
    body = JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    return reply(400, { problem: "Check your request." });
  }
  try {
    return reply(200, execute(token, body));
  } catch (error) {
    if (error instanceof DeskError) {
      if (error.status === 401) hit.count += 4;
      return reply(error.status, { problem: error.message });
    }
    return reply(503, { problem: "The desk is unavailable. Refresh before trying again." });
  }
}

/** Public noticeboard only. Caller ID never grants access to private data. */
export function cooperativeVoice(
  _number: string,
  words: string,
  language: string,
  source?: Cooperative,
): string | null {
  const s = words
    .normalize("NFC")
    .toLowerCase()
    .trim()
    .replace(/[.?!।,]+$/u, "")
    .replace(/([0-9०-९౦-౯])[,.](?=\s*[0-9०-९౦-౯])/gu, "$1")
    .replace(/[०-९౦-౯]/gu, (d) => String(d.charCodeAt(0) - (d >= "౦" ? 0xc66 : 0x966)));
  const command =
    /^(?:co-?operative|సహకార సంఘం|సహకార|సహకారి|सहकारी समिति|सहकारी)\s+(offers?|trucks?|ధరలు|లారీలు|भाव|ट्रक)(?:\s+([0-9 -]+))?$/u.exec(
      s,
    );
  if (!command) return null;
  const code = command[2]?.replace(/[ -]/g, "");
  const trucks = /^(?:trucks?|లారీలు|ट्रक)$/u.test(command[1]!);
  const te = /^స/.test(s) || (!/^स/.test(s) && /^(te\b|telugu)/i.test(language));
  const hi = /^स/.test(s) || /^(hi\b|hindi)/i.test(language);
  if (!code || !/^\d{6}$/.test(code))
    return te
      ? "సహకార ధరలు లేదా సహకార లారీలు అని చెప్పి ఆరు అంకెల ప్రకటన సంఖ్య చెప్పండి."
      : hi
        ? "सहकारी भाव या सहकारी ट्रक के बाद छह अंक का सार्वजनिक कोड बोलें।"
        : "Say cooperative offers or cooperative trucks followed by the six digit public bulletin number.";
  let item;
  try {
    item = (source ?? store()).announcement(code, trucks);
  } catch {
    return te
      ? "ఈ సేవ ప్రస్తుతం అందుబాటులో లేదు."
      : hi
        ? "यह सेवा अभी उपलब्ध नहीं है।"
        : "The cooperative desk is currently unavailable.";
  }
  if (!item)
    return te
      ? "ప్రస్తుతం ఈ ప్రకటన అందుబాటులో లేదు."
      : hi
        ? "अभी कोई सार्वजनिक सूचना नहीं है।"
        : "No current public listing was found.";
  const expires = new Date(item.until).toLocaleString(te ? "te-IN" : hi ? "hi-IN" : "en-IN", {
    timeZone: "Asia/Kolkata",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  if (item.type === "truck") {
    const fare = item.fare / 100;
    return te
      ? item.from + " నుంచి " + item.to + " వరకు మొత్తం లారీ అద్దె " + fare + " రూపాయలు. గడువు " + expires + ". బుకింగ్ చేయలేదు."
      : hi
        ? item.from +
          " से " +
          item.to +
          " तक पूरे ट्रक का किराया " +
          fare +
          " रुपये है। समय सीमा " +
          expires +
          "। बुकिंग नहीं हुई।"
        : "Proposed route from " +
          item.from +
          " to " +
          item.to +
          ". Total truck charge " +
          fare +
          " rupees. Closes " +
          expires +
          " India time. No booking has been made.";
  }
  const name = [item.area, item.source, item.crop, item.grade].join(", ");
  const price = item.paise / 100;
  const buyer = item.type === "buyer";
  return te
    ? "సంఘం తెలిపిన " +
        (buyer ? "కొనుగోలు ఆఫర్" : "స్థానిక ధర") +
        ". " +
        name +
        ". కిలోకు " +
        price +
        " రూపాయలు. గడువు " +
        expires +
        ". నిబంధనలు మళ్ళీ సరిచూసుకోండి."
    : hi
      ? "समिति की " +
        (buyer ? "खरीद पेशकश" : "स्थानीय दर") +
        "। " +
        name +
        "। प्रति किलो " +
        price +
        " रुपये। समय सीमा " +
        expires +
        "। शर्तें जाँच लें।"
      : "Latest cooperative " +
        (buyer ? "buyer offer" : "local price") +
        ". " +
        name +
        ". " +
        price +
        " rupees per kilogram. Valid until " +
        expires +
        " India time. Confirm the terms before selling.";
}
