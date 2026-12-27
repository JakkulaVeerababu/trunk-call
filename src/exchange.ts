import type { WebSocket } from "ws";
import { ringPhone } from "./phone.ts";
import { privateGreeting } from "./private-tasks.ts";
import { Keeper, type Owner, type Watch } from "./watch.ts";

const DEVICE = /^[a-f0-9-]{32,40}$/;

/** A browser proves who it is with a long random name that only it knows. */
export const ownerFrom = (device: unknown): Owner | undefined =>
  typeof device === "string" && DEVICE.test(device) ? { kind: "browser", id: device } : undefined;

/** Long enough for a phone to ring and the news to be heard. */
const DIALLING_MS = 90_000;

const name = (owner: Owner) => `${owner.kind}:${owner.id}`;

/** Knows which phones and pages can be rung, and which are on a call. */
export class Exchange {
  private open = new Map<string, Set<WebSocket>>();
  private talking = new Map<string, number>();
  /** The brief window in which an outbound call can receive a spoken follow-up. */
  private dialled = new Map<string, { at: number; watchId?: string; news?: Watch["news"]; locked?: boolean }>();
  readonly keeper: Keeper;
  private place: typeof ringPhone;

  constructor(file: string | null = "watches.json", place: typeof ringPhone = ringPhone) {
    this.place = place;
    this.keeper = new Keeper({
      file,
      changed: (owner) => this.tellPages(owner),
      ring: (watch) => this.ring(watch),
      busy: (owner) => (this.talking.get(name(owner)) ?? 0) > 0 || this.dialling(owner),
    });
  }

  /** Rings a phone. The words are spoken as soon as somebody picks up. */
  async dial(owner: Owner, language: string, words: string, watch?: Watch): Promise<boolean> {
    if (this.dialling(owner)) return false;
    for (const [key, call] of this.dialled) if (Date.now() - call.at >= DIALLING_MS) this.dialled.delete(key);
    // A shared handset may be picked up by anyone. Reserve the physical line,
    // but never cache an unprotected opening or send private news to the dialer.
    const locked = !!watch?.owner.taskKey;
    if (locked) words = privateGreeting(language);
    if (watch?.news && !watch.handsetTrial && !locked && watch.kind !== "reminder") {
      if (language === "te") words += " విన్నట్లయితే అందింది అని చెప్పండి.";
      if (language === "hi") words += " सुन लिया तो सुन लिया कहें।";
      if (language === "en") words += " Say received if you heard this update.";
    }
    const call = {
      at: Date.now(),
      locked,
      ...(watch?.news ? { watchId: watch.id, ...(locked ? {} : { news: watch.news }) } : {}),
    };
    this.dialled.set(name(owner), call);
    const rang = await (watch?.handsetTrial
      ? this.place(owner.id, language, words, watch.id, (attempt) => {
          watch.trialAttempt = attempt;
        })
      : this.place(owner.id, language, words, watch?.id, (attempt) => {
          if (watch && attempt.length <= 180) watch.deliveryAttempt = attempt;
        })
    ).catch(() => false);
    if (!rang && this.dialled.get(name(owner)) === call) this.dialled.delete(name(owner));
    return rang;
  }

  private dialling(owner: Owner): boolean {
    const call = this.dialled.get(name(owner));
    return Boolean(call && Date.now() - call.at < DIALLING_MS);
  }

  privateDelivery(owner: Owner): string | undefined {
    const call = this.dialled.get(name(owner));
    return call?.locked && this.dialling(owner) ? call.watchId : undefined;
  }

  /** A call that we placed is over, or nobody picked up. */
  rungOff(owner: Owner, watchId: string): void {
    const call = this.dialled.get(name(owner));
    if (call && (call.watchId ?? "") === watchId) this.dialled.delete(name(owner));
  }

  /** What they heard when they picked up, so they can ask about it. */
  currentDelivery(owner: Owner): string | undefined {
    const call = this.dialled.get(name(owner));
    if (
      call?.watchId &&
      Date.now() - call.at < DIALLING_MS &&
      this.keeper
        .of(owner)
        .some((w) => w.id === call.watchId && !w.handsetTrial && w.state === "ringing" && w.kind !== "daily")
    )
      return call.watchId;
    return undefined;
  }

  newsToldTo(owner: Owner): Watch["news"] {
    const call = this.dialled.get(name(owner));
    return call?.watchId &&
      Date.now() - call.at < DIALLING_MS &&
      this.keeper.of(owner).some((w) => w.id === call.watchId && !w.handsetTrial && w.state === "ringing")
      ? call.news
      : undefined;
  }

  callBegan(owner: Owner): void {
    this.talking.set(name(owner), (this.talking.get(name(owner)) ?? 0) + 1);
  }

  callEnded(owner: Owner): void {
    const left = (this.talking.get(name(owner)) ?? 1) - 1;
    if (left > 0) this.talking.set(name(owner), left);
    else this.talking.delete(name(owner));
    this.tellPages(owner);
  }

  /** A page that stays open can ring. */
  connect(owner: Owner, page: WebSocket): void {
    const pages = this.open.get(owner.id) ?? new Set();
    this.open.set(owner.id, pages.add(page));
    page.on("close", () => {
      pages.delete(page);
      if (!pages.size) this.open.delete(owner.id);
    });
    void this.keeper.loaded.then(() => {
      this.tellPages(owner);
      this.keeper.ringNow(owner);
    });
  }

  tellPages(owner: Owner): void {
    if (owner.kind !== "browser") return;
    const watches = this.keeper.history(owner);
    this.send(owner, { type: "watches", watches });
  }

  private send(owner: Owner, event: object): boolean {
    let sent = false;
    for (const page of this.open.get(owner.id) ?? []) {
      if (page.readyState !== page.OPEN) continue;
      page.send(JSON.stringify(event));
      sent = true;
    }
    return sent;
  }

  private async ring(watch: Watch): Promise<boolean> {
    if (watch.owner.kind === "phone") return this.dial(watch.owner, watch.language, watch.news!.spoken, watch);
    this.tellPages(watch.owner);
    return this.send(watch.owner, {
      type: "ring",
      id: watch.id,
      language: watch.language,
      about: watch.about,
      demo: watch.demo || watch.routine,
    });
  }
}
