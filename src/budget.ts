import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { isoDay } from "./when.ts";

/**
 * Everything the app spends in one day, from every program that uses it, with a limit.
 * Prices are list prices, so the bill can differ a little.
 */
export class Budget {
  private folder: URL | null;
  private limit: number;
  private today: () => string;
  private memory = new Map<string, number>();

  constructor({ folder = null, limit, today = isoDay }: { folder?: URL | null; limit: number; today?: () => string }) {
    this.folder = folder;
    this.limit = limit;
    this.today = today;
  }

  add(product: string, rupees: number): void {
    if (!Number.isFinite(rupees) || rupees <= 0) return;
    const day = this.today();
    if (!this.folder) return void this.memory.set(day, (this.memory.get(day) ?? 0) + rupees);
    mkdirSync(this.folder, { recursive: true });
    // One line for each cost, so two programs can write at the same time.
    appendFileSync(new URL(`${day}.log`, this.folder), `${rupees.toFixed(6)} ${product}\n`);
  }

  spent(): number {
    const day = this.today();
    if (!this.folder) return this.memory.get(day) ?? 0;
    try {
      return readFileSync(new URL(`${day}.log`, this.folder), "utf8").split("\n").reduce((sum, line) => sum + (Number.parseFloat(line) || 0), 0);
    } catch {
      return 0;
    }
  }

  /** No new call, letter or price check starts after this. A call that is already open may finish. */
  reached(): boolean {
    return this.limit > 0 && this.spent() >= this.limit;
  }
}

/** Tests never touch the real numbers. */
const testing = Boolean(process.env.NODE_TEST_CONTEXT);
export const budget = new Budget({ folder: testing ? null : new URL("../data/spend/", import.meta.url), limit: Number(process.env.DAILY_RUPEES ?? 100) });
