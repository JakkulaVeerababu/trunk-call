import type { WebSocket } from "ws";
import { ringPhone } from "./phone.ts";
import { Keeper, type Owner, type Watch } from "./watch.ts";

const DEVICE = /^[a-f0-9-]{32,40}$/;

/** A browser proves who it is with a long random name that only it knows. */
export const ownerFrom = (device: unknown): Owner | undefined => (typeof device === "string" && DEVICE.test(device) ? { kind: "browser", id: device } : undefined);

/** Long enough for a phone to ring and the news to be heard. */
const DIALLING_MS = 90_000;
const TOLD_MS = 10 * 60_000;

const name = (owner: Owner) => `${owner.kind}:${owner.id}`;

/** Knows which phones and pages can be rung, and which are on a call. */
export class Exchange {
  private open = new Map<string, Set<WebSocket>>();
  private talking = new Map<string, number>();
  /** Phones that we are ringing, or have just rung, and the news they were told. */
  private dialled = new Map<string, { at: number; ringing: boolean; news?: Watch["news"] }>();
  readonly keeper: Keeper;
  private place: typeof ringPhone;

  constructor(file: string | null = "watches.json", place: typeof ringPhone = ringPhone) {
    this.place = place;
    this.keeper = new Keeper({ file, ring: (watch) => this.ring(watch), busy: (owner) => (this.talking.get(name(owner)) ?? 0) > 0 || this.dialling(owner) });
  }

  /** Rings a phone. The words are spoken as soon as somebody picks up. */
  async dial(owner: Owner, language: string, words: string, watch?: Watch): Promise<boolean> {
    if (this.dialling(owner)) return false;
    for (const [key, call] of this.dialled) if (Date.now() - call.at > TOLD_MS) this.dialled.delete(key);
    const call = { at: Date.now(), ringing: true, ...(watch?.news ? { news: watch.news } : {}) };
    this.dialled.set(name(owner), call);
    const rang = await this.place(owner.id, language, words, watch?.id).catch(() => false);
    if (!rang) this.dialled.delete(name(owner));
    return rang;
  }

  private dialling(owner: Owner): boolean {
    const call = this.dialled.get(name(owner));
    return Boolean(call?.ringing && Date.now() - call.at < DIALLING_MS);
  }

  /** A call that we placed is over, or nobody picked up. */
  rungOff(owner: Owner): void {
    const call = this.dialled.get(name(owner));
    if (call) call.ringing = false;
  }

  /** What they heard when they picked up, so they can ask about it. */
  newsToldTo(owner: Owner): Watch["news"] {
    const call = this.dialled.get(name(owner));
    return call && Date.now() - call.at < TOLD_MS ? call.news : undefined;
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
    const watches = this.keeper.of(owner).map(({ id, about, nextAt, kind, checks, time }) => ({ id, about, nextAt, kind, checks, time }));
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
    return this.send(watch.owner, { type: "ring", id: watch.id, language: watch.language, about: watch.about });
  }
}
