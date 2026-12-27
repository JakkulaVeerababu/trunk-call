import { isoDay } from "../when.ts";

/** Only public, unpersonalized page text. Never retain a screenshot, call, quote
 * book, list of destinations or inputs the caller supplied for the calculation. */
export class MarketTables {
  private values = new Map<string, { at: number; text: string }>();
  read(url: string, at: number) {
    const r = this.values.get(url);
    if (!r) return;
    if (at < r.at || at - r.at >= 60_000 || isoDay(r.at) !== isoDay(at)) {
      this.values.delete(url);
      return;
    }
    return r.text;
  }
  put(url: string, text: string, at: number) {
    if (!url.startsWith("https://mandibhavindia.in/en/mandi/") || !text || text.length > 160000) return;
    this.values.delete(url);
    if (this.values.size >= 48) this.values.delete(this.values.keys().next().value!);
    this.values.set(url, { at, text });
  }
}
