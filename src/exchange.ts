import type { WebSocket } from "ws";
import { ringPhone } from "./phone.ts";
import { Keeper, type Owner, type Watch } from "./watch.ts";

const DEVICE = /^[a-f0-9-]{32,40}$/;

/** A browser proves who it is with a long random name that only it knows. */
export const ownerFrom = (device: unknown): Owner | undefined => (typeof device === "string" && DEVICE.test(device) ? { kind: "browser", id: device } : undefined);

const name = (owner: Owner) => `${owner.kind}:${owner.id}`;

/** Knows which phones and pages can be rung, and which are on a call. */
export class Exchange {
  private open = new Map<string, Set<WebSocket>>();
  private talking = new Map<string, number>();
  readonly keeper: Keeper;

  constructor(file: string | null = "watches.json") {
    this.keeper = new Keeper({ file, ring: (watch) => this.ring(watch), busy: (owner) => (this.talking.get(name(owner)) ?? 0) > 0 });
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
    const watches = this.keeper.of(owner).map(({ id, about, nextAt, kind, checks }) => ({ id, about, nextAt, kind, checks }));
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
    if (watch.owner.kind === "phone") return ringPhone(watch.owner.id, watch.language, watch.news!.spoken, watch.id);
    this.tellPages(watch.owner);
    return this.send(watch.owner, { type: "ring", id: watch.id, language: watch.language, about: watch.about });
  }
}
