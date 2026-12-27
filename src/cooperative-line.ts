import { randomBytes } from "node:crypto";
import { deskTurn } from "./cooperative.ts";
import { type DeskMessage, startsDesk } from "./cooperative-calls.ts";
import type { PhoneReply } from "./phone.ts";

const unavailable: PhoneReply = { say: "Private desk unavailable. Call again to check the status.", status: "ended" };

async function request(input: DeskMessage): Promise<PhoneReply> {
  if (process.env.TRUNK_BULLETIN_WEB !== "1") return deskTurn(input);
  const response = await fetch("http://127.0.0.1:8080/internal/desk", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(2200),
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) return unavailable;
  const { say, status } = (await response.json()) as Partial<PhoneReply>;
  if (typeof say !== "string" || say.length > 1000 || (status !== "listening" && status !== "ended"))
    return unavailable;
  return { say, status };
}

type Line = { session: string; number: string; lang: string; busy: boolean; used: number };

/** Keep desk speech entirely outside the general operator, transcript and viewing-code flows. */
export class MemberLines {
  private calls = new Map<string, Line>();
  private finished = new Map<string, number>();
  private send: typeof request;

  constructor(send = request) {
    this.send = send;
  }
  get size() {
    return this.calls.size;
  }
  handles(id: string) {
    return this.calls.has(id) || this.finished.has(id);
  }
  accepts(id: string, words: string) {
    return this.handles(id) || startsDesk(words);
  }

  close(id: string) {
    if (!this.calls.delete(id)) return;
    if (this.finished.size >= 5000) this.finished.delete(this.finished.keys().next().value!);
    this.finished.set(id, Date.now());
  }

  sweep() {
    const now = Date.now();
    for (const [id, line] of this.calls) if (now - line.used > 120_000) this.close(id);
    for (const [id, t] of this.finished) if (now - t > 15 * 60_000) this.finished.delete(id);
  }

  async turn(id: string, number: string | null, words: string, lang: string, admitted: boolean): Promise<PhoneReply> {
    let line = this.calls.get(id);
    if (!number || this.finished.has(id) || (line ? line.number !== number : !admitted || !startsDesk(words))) {
      this.close(id);
      return unavailable;
    }
    if (!line) {
      line = { session: randomBytes(32).toString("hex"), number, lang, busy: false, used: Date.now() };
      this.calls.set(id, line);
    }
    if (line.busy) return { say: "Please wait for the current answer.", status: "listening" };
    line.busy = true;
    line.used = Date.now();
    if (/^(te|hi|en)$/.test(lang) && !/^[\d .-]+$/.test(words)) line.lang = lang;
    try {
      const reply = await this.send({
        session: line.session,
        number,
        words,
        lang: /^(te|hi)$/.test(line.lang) ? line.lang : "en",
      });
      if (!this.calls.has(id)) return unavailable;
      if (reply.status === "ended") this.close(id);
      return reply;
    } catch {
      this.close(id);
      return unavailable;
    } finally {
      line.busy = false;
    }
  }
}
