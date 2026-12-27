import { readFile } from "node:fs/promises";
import type { TaskEvent } from "./operator/navigator.ts";
import { JsonFile } from "./store.ts";

/** What the operator saw and did for one answer, so anyone can check it afterwards. */
export interface Replay {
  at: number;
  question: string;
  language: string;
  answer: string;
  quotes: string[];
  url: string;
  site: string;
  frames: { image: string; url: string; title: string; text: string }[];
}

const MOST_FRAMES = 14;

/** Pairs each picture of the page with what the operator did there. */
export class Tape {
  private frames: Replay["frames"] = [];

  add(event: TaskEvent): void {
    if (event.type === "screen") {
      this.frames.push({ image: event.image, url: event.url, title: event.title, text: "" });
      // Keep the first few and the last ones: the start and the proof matter most.
      if (this.frames.length > MOST_FRAMES) this.frames.splice(3, 1);
    } else if (event.type === "step" || event.type === "rejected") {
      const last = this.frames.at(-1);
      if (last) last.text = event.type === "step" ? event.text : `Answer held back: ${event.problem}`;
    }
  }

  finish(rest: Omit<Replay, "at" | "frames">): Replay | null {
    const last = this.frames.at(-1);
    if (!last) return null;
    last.text = `Proof found: ${rest.quotes.join(" · ").slice(0, 200)}`;
    return { ...rest, at: Date.now(), frames: this.frames };
  }
}

const ID = /^[a-f0-9]{24}$/;

export async function saveReplay(replay: Replay): Promise<string> {
  const id = crypto.randomUUID().replaceAll("-", "").slice(0, 24);
  await new JsonFile<Replay>(`replays/${id}.json`).save(replay);
  return id;
}

export async function loadReplay(id: string): Promise<Replay | null> {
  if (!ID.test(id)) return null;
  return readFile(new URL(`../data/replays/${id}.json`, import.meta.url), "utf8").then(
    (text) => JSON.parse(text) as Replay,
    () => null,
  );
}
