import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { numberSetting } from "./config.ts";
import { dayLimits } from "./day-limits.ts";
import { isoDay } from "./when.ts";

/**
 * Everything the app spends in one day, from every program that uses it, with a limit.
 * Prices are list prices, so the bill can differ a little.
 */
export class Budget {
  private folder: URL | null;
  private limit: number | ((day: string) => number);
  private today: () => string;
  private memory = new Map<string, number>();

  constructor({
    folder = null,
    limit,
    today = isoDay,
  }: { folder?: URL | null; limit: number | ((day: string) => number); today?: () => string }) {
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

  spent(day = this.today()): number {
    if (!this.folder) return this.memory.get(day) ?? 0;
    try {
      return readFileSync(new URL(`${day}.log`, this.folder), "utf8")
        .split("\n")
        .reduce((sum, line) => sum + (Number.parseFloat(line) || 0), 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
      // The day's costs are not known, so nothing more is spent until somebody looks.
      console.error("The spending log cannot be read:", (error as NodeJS.ErrnoException).code ?? "unknown");
      return Number.POSITIVE_INFINITY;
    }
  }

  /** No new call, letter or price check starts after this. A call that is already open may finish. */
  reached(): boolean {
    return !this.canStart(0);
  }

  /** Allow for estimated pending charges before starting a background task. */
  canStart(estimatedRupees: number): boolean {
    const day = this.today();
    const limit = typeof this.limit === "number" ? this.limit : this.limit(day);
    if (!Number.isFinite(estimatedRupees) || estimatedRupees < 0) return false;
    if (!limit) return true;
    const spent = this.spent(day);
    return spent < limit && spent + estimatedRupees <= limit;
  }
}

/** Tests never touch the real numbers. */
const testing = Boolean(process.env.NODE_TEST_CONTEXT);
const baseLimit = numberSetting("DAILY_RUPEES", 100);
export const budget = new Budget({
  folder: testing ? null : new URL("../data/spend/", import.meta.url),
  limit: (day) => dayLimits(day)?.rupees ?? baseLimit,
});
