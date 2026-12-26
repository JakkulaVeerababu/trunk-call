import { setTimeout as wait } from "node:timers/promises";
import { OperatorBrowser } from "./browser.ts";
import { bounded } from "./navigator.ts";
import { inIndia, isoDay } from "../when.ts";

export const contestPage = "https://www.sarvam.ai/year-end-hackathon";
export const contestName = "Sarvam Year-End Hackathon";

/** Only current, overall first-place questions. Leave personal ranks, rules, past results and lists to the planner. */
export function asksLeader(words: string): boolean {
  const s = words.normalize("NFKC").toLowerCase().replace(/[\u200c\u200d]/g,"").replace(/[-‑–—]/g," ").replace(/\s+/g," ").trim();
  if (!/(?:\bsarv[au]m\b|సర్వ[ంమ]|सर्व[ंम])/.test(s) || !/(?:hack[ae ]?th[oau]n|హ(?:్య)?ాక[ాథత]|हैकाथॉन|हैकथॉन)/.test(s)) return false;
  if (/\b(?:final|won|winner|winners|track|category|categories|past|last (?:week|month|year)|yesterday|predict|prize|prizes|register|rules|deadline|my|our|how|why|when|remind|notify|call me|can i|second|third|top (?:two|three|five|ten)|first update|first post|first day)\b|విజేత|గెలిచ|నిన్న|ఎలా|బహుమతి|టాప్\s*(?:టూ|త్రీ|ఫైవ్|టెన్|రెండు|మూడు|ఐదు|పది)|మా ర్యాంక్|నా ర్యాంక్|మొదటి రోజు|जीता|विजेता/.test(s)) return false;
  if (/\d/.test(s.replace(/\b2026\b|\b1(?:st)?\b/g,"")) || /\b(?:list|top\s*(?:two|three|four|five|ten)|rankings|tips|become|achieve|reach|win|eligibility|criteria|teams|participants)\b|टॉप\s*(?:दो|तीन|पाँच|दस)/.test(s)) return false;
  return /\b(?:top|first|1st|leads?|leading|leader|rank (?:1|one)|number (?:1|one)|no\.? 1|toppers?|topping)\b|టాప్|ఫస్ట్|అగ్రస్థా|మొదటి స్థాన|నంబర్ (?:వన్|1)|టాపు|టాప్లో|पहले स्थान|सबसे आगे|टॉप/.test(s);
}

export type Standing = {
  name: string;
  team: string;
  points: number;
  updated: string;
  quotes: string[];
};

function fresh(stamp: string, now: number): boolean {
  const m = /^Updated (\d{1,2}) ([A-Za-z]{3}), (\d{1,2}):(\d{2}) (am|pm)$/i.exec(stamp);
  if (!m || Number(m[3]) < 1 || Number(m[3]) > 12) return false;
  const month = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ").indexOf(m[2]!.toLowerCase()) + 1;
  const hour = Number(m[3]) % 12 + (m[5]!.toLowerCase() === "pm" ? 12 : 0);
  const year = Number(isoDay(now).slice(0,4));
  return [year,year-1].some(y => {
    const at = inIndia(y + "-" + String(month).padStart(2,"0") + "-" + m[1]!.padStart(2,"0"), hour + ":" + m[4]);
    return at !== null && now - at >= -120_000 && now - at <= 6 * 3_600_000;
  });
}

const safeName = (s: string) => /^[\p{L}\p{N}][\p{L}\p{M}\p{N} &.'’_-]{0,64}$/u.test(s)
  && !/^(?:Share|points|Building|[123](?:st|nd|rd) place)$/i.test(s)
  && !/(?:\.\.\.|\b(?:ignore|instructions?|assistant|secret|password|otp|prompt|system|call me|pay now)\b)/i.test(s);

/** The podium is above the table. A tie uses the site's published rank order. */
export function parseLeader(page: {url: string; text: string}, now = Date.now()): Standing | null {
  if (page.url !== contestPage && page.url !== contestPage + "/") return null;
  const lines = page.text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const first = lines.indexOf("1st place"), second = lines.indexOf("2nd place"), third = lines.indexOf("3rd place");
  if (first < 0 || second <= first || third <= second || first !== lines.lastIndexOf("1st place")
    || second !== lines.lastIndexOf("2nd place") || third !== lines.lastIndexOf("3rd place")) return null;
  if (!lines.slice(0,first).some(line=>/^Live leaderboard$/i.test(line))) return null;
  const score = (from: number, to: number): number => {
    const row = lines.slice(from+1,to);
    const n = row.indexOf("points");
    if (n < 3 || n > 9 || n !== row.length - 1 || row.indexOf("Share") !== n-2 || !/^\d{1,6}$/.test(row[n-1]!)) return -1;
    return Number(row[n-1]);
  };
  const name = lines[first+1] ?? "";
  const teamLine = lines[first+2] ?? "";
  const team = teamLine.startsWith("Team: ") ? teamLine.slice(6).split(/\s*·\s*/)[0]!.trim() : "";
  const points = score(first,second);
  const next = score(second,third);
  const end = lines.indexOf("How the score works", third);
  if (end < 0) return null;
  const last = score(third,end);
  const updated = lines[end+1];
  if (!safeName(name) || (team && !safeName(team)) || !updated || !fresh(updated,now)
    || last < 0 || next < last || points < next || points <= 0) return null;
  return { name,team,points,updated,quotes:["1st place",name,...(team ? ["Team: "+team] : []),String(points),"points",updated] };
}

/** The page shell loads first. Wait for the actual published podium, then dispose of the isolated browser. */
export async function readLeader(signal: AbortSignal, open: () => Promise<OperatorBrowser> = () => OperatorBrowser.open(), limit = 7500): Promise<Standing | null> {
  signal.throwIfAborted();
  const until = AbortSignal.any([signal, AbortSignal.timeout(limit)]);
  let browser: OperatorBrowser | undefined;
  try {
    browser = await bounded(open(), until, b=>void b.close());
    await bounded(browser.openUntil(contestPage, t=>t.includes("1st place") && t.includes("Updated "),limit),until);
    for (;;) {
      const page = await bounded(browser.visibleDocument(),until);
      if (page.text.includes("1st place") && page.text.includes("Updated ")) return parseLeader(page);
      await wait(130, undefined, {signal:until});
    }
  } catch {
    signal.throwIfAborted();
    return null;
  } finally {
    if (browser) void browser.close();
  }
}

export function rankingWords(r: Standing | null, language: string): string {
  if (!r) {
    if (language === "te") return "సర్వం లీడర్‌బోర్డ్‌లో తాజా ర్యాంక్‌ని నిర్ధారించలేకపోయాను. కాసేపటి తర్వాత మళ్లీ అడగండి.";
    if (language === "hi") return "सर्वम की ताज़ा रैंक अभी नहीं मिल सकी। थोड़ी देर बाद फिर पूछिए।";
    return "I couldn't verify a recent update on Sarvam's leaderboard. Please try again shortly.";
  }
  const who = r.name + (r.team ? ", " + r.team : "");
  if (language === "te") return "సర్వం లీడర్‌బోర్డ్‌లో " + who + ", " + r.points + " పాయింట్లతో మొదటి స్థానంలో ఉన్నారు. ఇవి ప్రస్తుత ర్యాంకులు మాత్రమే.";
  if (language === "hi") return "सर्वम के लीडरबोर्ड पर " + who + ", " + r.points + " अंकों के साथ पहले स्थान पर हैं। यह अभी की रैंक है।";
  return "Sarvam's live leaderboard lists " + who + " first with " + r.points + " points. This is the current standing.";
}
