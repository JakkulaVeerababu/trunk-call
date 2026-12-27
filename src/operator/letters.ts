/**
 * Writes Indian scripts in English letters, sound by sound. A translation model
 * may turn an unknown village into another word (దొమ్మేరు became "Dodmeeru"),
 * and this cannot: every letter is simply looked up.
 *
 * The Unicode blocks of these scripts share one layout, so one table serves all.
 */
const FIRST = 0x0900;
const LAST = 0x0d7f;
const VOWELS: Record<number, string> = {
  0x05: "a",
  0x06: "a",
  0x07: "i",
  0x08: "i",
  0x09: "u",
  0x0a: "u",
  0x0b: "ru",
  0x0d: "e",
  0x0e: "e",
  0x0f: "e",
  0x10: "ai",
  0x11: "o",
  0x12: "o",
  0x13: "o",
  0x14: "au",
};
const SIGNS: Record<number, string> = {
  0x3e: "a",
  0x3f: "i",
  0x40: "i",
  0x41: "u",
  0x42: "u",
  0x43: "ru",
  0x45: "e",
  0x46: "e",
  0x47: "e",
  0x48: "ai",
  0x49: "o",
  0x4a: "o",
  0x4b: "o",
  0x4c: "au",
};
const CONSONANTS: Record<number, string> = {
  0x15: "k",
  0x16: "kh",
  0x17: "g",
  0x18: "gh",
  0x19: "n",
  0x1a: "ch",
  0x1b: "chh",
  0x1c: "j",
  0x1d: "jh",
  0x1e: "n",
  0x1f: "t",
  0x20: "th",
  0x21: "d",
  0x22: "dh",
  0x23: "n",
  0x24: "t",
  0x25: "th",
  0x26: "d",
  0x27: "dh",
  0x28: "n",
  0x29: "n",
  0x2a: "p",
  0x2b: "ph",
  0x2c: "b",
  0x2d: "bh",
  0x2e: "m",
  0x2f: "y",
  0x30: "r",
  0x31: "r",
  0x32: "l",
  0x33: "l",
  0x34: "zh",
  0x35: "v",
  0x36: "sh",
  0x37: "sh",
  0x38: "s",
  0x39: "h",
  0x58: "k",
  0x59: "kh",
  0x5a: "g",
  0x5b: "z",
  0x5c: "r",
  0x5d: "rh",
  0x5e: "f",
  0x5f: "y",
};
const VIRAMA = 0x4d;
const NUKTA = 0x3c;
/** Hindi, Marathi, Bengali, Punjabi, Gujarati and Odia do not say the last "a" of a word. */
const DROPS_LAST_A = new Set([0x0900, 0x0980, 0x0a00, 0x0a80]);
const CHILLU: Record<number, string> = { 0x0d7a: "n", 0x0d7b: "n", 0x0d7c: "r", 0x0d7d: "l", 0x0d7e: "l", 0x0d7f: "k" };

export function englishLetters(text: string): string {
  return text
    .normalize("NFC")
    .split(/(\s+)/)
    .map((word) => {
      let out = "";
      let openA = false;
      let block = 0;
      for (const char of word) {
        const code = char.codePointAt(0)!;
        if (code === 0x200c || code === 0x200d) continue;
        if (CHILLU[code]) {
          out += (openA ? "a" : "") + CHILLU[code];
          openA = false;
          continue;
        }
        if (code < FIRST || code > LAST) {
          if (openA) out += "a";
          openA = false;
          out += char;
          continue;
        }
        block = code & 0xff80;
        const place = code & 0x7f;
        if (CONSONANTS[place]) {
          out += (openA ? "a" : "") + CONSONANTS[place];
          openA = true;
        } else if (SIGNS[place]) {
          out += SIGNS[place];
          openA = false;
        } else if (VOWELS[place]) {
          out += (openA ? "a" : "") + VOWELS[place];
          openA = false;
        } else if (place === VIRAMA) openA = false;
        else if (place === 0x01 || place === 0x02 || (block === 0x0a00 && place === 0x70)) {
          out += (openA ? "a" : "") + "n";
          openA = false;
        } else if (place === NUKTA) out = out.replace(/ph$/, "f").replace(/j$/, "z");
        else {
          if (openA) out += "a";
          openA = false;
        }
      }
      return openA && !DROPS_LAST_A.has(block) ? `${out}a` : out;
    })
    .join("");
}

/** How many letters differ between two words. */
export function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1)
      next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + Number(a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length]!;
}
