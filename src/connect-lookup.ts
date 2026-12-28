import type { Condition, Lang } from "./connect-voice.ts";
import { stationCode } from "./operator/between.ts";
import { OperatorBrowser } from "./operator/browser.ts";
import { forecastAnswer, forecastPage } from "./operator/forecast.ts";
import { delayAlert } from "./operator/journey.ts";
import { englishLetters } from "./operator/letters.ts";
import { bounded } from "./operator/navigator.ts";
import { findSite } from "./operator/sites.ts";
import { sound } from "./operator/sound.ts";
import { townNamed } from "./operator/towns.ts";
import { isStation } from "./operator/trains.ts";
import { inIndia, isoDay, MONTHS, WEEKDAYS } from "./when.ts";

type Result = { state: "met" | "waiting" | "unavailable"; detail: string };
type Train = Extract<Condition, { kind: "train" }>;
type Open = () => Promise<OperatorBrowser>;
const unavailable = (): Result => ({ state: "unavailable", detail: "" });
const waiting = (): Result => ({ state: "waiting", detail: "" });
const minute = 60_000;
const day = 1440 * minute;
const ntes = findSite("trains")!.url;
const compact = (s: string) => s.replace(/\s+/g, " ").trim();
const local = (at: number, language: Lang) =>
  new Date(at).toLocaleDateString(language + "-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });

// Prefer exact local spellings where letter-by-letter transliteration differs
// from the railway or town directory. Do not substitute nearby cities.
const aliases = new Map(
  [
    ["హైదరాబాద్", "Hyderabad"],
    ["హైదరాబాదు", "Hyderabad"],
    ["हैदराबाद", "Hyderabad"],
    ["సికింద్రాబాద్", "Secunderabad"],
    ["सिकंदराबाद", "Secunderabad"],
    ["దిల్లీ", "Delhi"],
    ["दिल्ली", "Delhi"],
    ["న్యూఢిల్లీ", "New Delhi"],
    ["नई दिल्ली", "New Delhi"],
    ["ముంబై", "Mumbai"],
    ["मुंबई", "Mumbai"],
    ["విశాఖపట్నం", "Visakhapatnam"],
    ["विशाखापट्टनम", "Visakhapatnam"],
    ["लखनऊ", "Lucknow"],
    ["कानपुर", "Kanpur"],
    ["कोलकाता", "Kolkata"],
    ["हावड़ा", "Howrah"],
    ["चंडीगढ़", "Chandigarh"],
    ["अहमदाबाद", "Ahmedabad"],
    ["नागपुर", "Nagpur"],
    ["आगरा", "Agra"],
  ].map(([name, town]) => [name!.normalize("NFC"), town!] as const),
);
function nameOf(input: string) {
  const name = compact(input).normalize("NFC");
  return aliases.get(name) ?? englishLetters(name);
}
function stationName(input: string) {
  const base = compact(input).replace(/ (?:జంక్షన్|(?:రైల్వే )?స్టేషన్|जंक्शन|(?:रेलवे )?स्टेशन)$/u, "");
  const name = nameOf(base);
  // "Mumbai CSMT" identifies the station even when NTES abbreviates its full name.
  const explicit = /^(.+) ([A-Z]{2,5})$/.exec(name);
  return explicit && stationCode(explicit[1]!) === explicit[2] ? explicit[2]! : name;
}

function calendar(iso: string) {
  const date = new Date(iso + "T00:00:00Z");
  const month = MONTHS[date.getUTCMonth()]!.slice(0, 3);
  const label = date.getUTCDate() + " " + month;
  const short = iso.slice(8) + "-" + month;
  return { label, short, full: short + "-" + iso.slice(0, 4), weekday: WEEKDAYS[date.getUTCDay()]! };
}

async function rainCheck(
  condition: Extract<Condition, { kind: "rain" }>,
  now: number,
  language: Lang,
  signal: AbortSignal,
  open: Open,
): Promise<Result> {
  const today = isoDay(now);
  const at = inIndia(condition.day, "00:00");
  const name = nameOf(condition.place);
  if (!/^[A-Za-z][A-Za-z .'-]{1,59}$/.test(name)) return unavailable();
  const town = townNamed(name);
  if (!town || at === null || condition.day < today || at > now + 9 * day) return unavailable();
  const page = await bounded(forecastPage(town, signal, open), signal, (late) => void late?.browser.close());
  if (!page) return unavailable();
  try {
    const { url, text } = await bounded(page.browser.visibleDocument(), signal);
    const expected = "https://www.yr.no/en/forecast/daily-table/" + town.lat.toFixed(3) + "," + town.lon.toFixed(3);
    if (url !== page.url || url !== expected || !page.village) return unavailable();
    const lines = text.split("\n").map(compact).filter(Boolean);
    // Coordinates establish the location. A conflicting place header still vetoes the result.
    const headers = lines.filter((line) => /\([^)]+\), elevation -?\d+ m$/.test(line));
    if (headers.length > 1) return unavailable();
    const placeLine = headers[0] ? lines.indexOf(headers[0]) : -1;
    if (
      placeLine >= 0 &&
      (sound(lines[placeLine - 1] ?? "") !== sound(town.name) || !lines[placeLine]!.includes(town.state + " (India)"))
    )
      return unavailable();
    const current = calendar(today);
    const target = calendar(condition.day);
    const dates = lines.filter((line) =>
      /^(?:Today|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday) \d{1,2} [A-Z][a-z]{2}\.$/.test(line),
    );
    const labels = (date: ReturnType<typeof calendar>, isToday: boolean) =>
      [date.weekday, ...(isToday ? ["Today"] : [])].map((prefix) => prefix + " " + date.label + ".");
    if (
      !labels(current, true).includes(dates[0] ?? "") ||
      dates.filter((d) => labels(current, true).includes(d)).length !== 1 ||
      dates.filter((d) => labels(target, condition.day === today).includes(d)).length !== 1
    )
      return unavailable();
    const updates = lines.filter((line) => /^Updated\b/i.test(line));
    const clock = /^Updated (\d{1,2}:\d\d)\.?$/.exec(updates[0] ?? "")?.[1];
    const updated = clock && inIndia(today, clock);
    if (updates.length !== 1 || !updated || updated > now || now - updated > 360 * minute) return unavailable();
    const answer = forecastAnswer("rain on " + target.label, text, new Date(now), page.village);
    if (!answer) return unavailable();
    const start = lines.findIndex((line) => labels(target, condition.day === today).includes(line));
    const end = lines.findIndex((line, i) => i > start && (dates.includes(line) || /^(Tonight |Updated )/.test(line)));
    if (
      end <= start ||
      lines.indexOf(updates[0]!) < end ||
      lines.slice(start, end).filter((line) => line === "Precipitation").length !== 1
    )
      return unavailable();
    const amount = Number(/^Precipitation (\d+(?:\.\d+)?) ?mm$/.exec(answer.quotes.at(-1) ?? "")?.[1]);
    const heat = answer.quotes.find((q) => /^-?\d+°\/-?\d+°$/.test(q));
    const [high, low] = heat?.replaceAll("°", "").split("/").map(Number) ?? [];
    if (
      !Number.isFinite(amount) ||
      amount > 3000 ||
      high === undefined ||
      low === undefined ||
      high < low ||
      high > 60 ||
      low < -70
    )
      return unavailable();
    if (amount === 0) return waiting();
    const date = local(at, language),
      place = town.name;
    return {
      state: "met",
      detail: {
        en: "Yr forecasts " + amount + " mm of rain in " + place + " on " + date + ".",
        hi: date + " को " + place + " में " + amount + " मिलीमीटर बारिश का अनुमान है।",
        te: date + "న " + place + "లో " + amount + " మిల్లీమీటర్ల వర్షం కురిసే అవకాశం ఉంది.",
      }[language],
    };
  } finally {
    await page.browser.close();
  }
}

// The Indian Railways page presents the train instances only after submission.
// Use a unique date control, never the first result or the computer's local date.
async function livePage(browser: OperatorBrowser, train: string, date: string) {
  await browser.goto(ntes, 12000);
  const first = await browser.observe();
  const fields = first.elements.filter(
    (el) =>
      !el.forbidden && /^(textbox|search|combobox|tel)$/.test(el.role) && /^Train No\.?\s*\/\s*Name$/i.test(el.label),
  );
  if (!first.url.startsWith(ntes) || fields.length !== 1) return;
  await browser.type(fields[0]!.ref, train, true);
  const runs = await browser.observe();
  if (!runs.url.startsWith(ntes)) return;
  const exact = calendar(date);
  const matches = (s: string) => s.includes(exact.full) || s === exact.short || s === date;
  const choices = runs.elements.filter(
    (el) =>
      !el.forbidden &&
      (el.options?.some(matches) || (/^(?:button|link|span|div|td|option)$/.test(el.role) && matches(el.label))),
  );
  if (choices.length > 1) return;
  const choice = choices[0];
  if (choice?.options) {
    const options = choice.options.filter(matches);
    if (options.length !== 1) return;
    await browser.select(choice.ref, options[0]!);
  } else if (choice) await browser.click(choice.ref);
  return browser.visibleDocument();
}

// NTES prints times as "17:33 25-Dec". Resolve the omitted year only within
// this service's four-day run window, including across New Year.
function instant(origin: number, time: string, label: string) {
  for (let i = 0; i < 4; i++) {
    const iso = isoDay(origin + i * day);
    if (calendar(iso).short === label) return inIndia(iso, time);
  }
  return null;
}

function trainResult(condition: Train, now: number, language: Lang, origin: number, text: string): Result {
  const { train, minutes } = condition;
  const date = isoDay(origin);
  const ids = new Set(text.match(/\b\d{5}\b/g));
  const page = compact(text);
  const starts = [...page.matchAll(/\bStart Date\s*:\s*(\d\d-[A-Za-z]{3}-\d{4})\b/g)];
  if (
    ids.size !== 1 ||
    !ids.has(train) ||
    !/^(?:Train\s*(?:No\.?|Number)?\s*:?\s*)?\d{5}\b|\(\d{5}\)/im.test(text) ||
    starts.length !== 1 ||
    page.match(/\bStart Date\s*:/gi)?.length !== 1 ||
    starts[0]![1] !== calendar(date).full ||
    /\b(?:cancelled|canceled|diverted|terminated|rescheduled|not running|not yet started|not departed|not arrived)\b/i.test(
      page,
    )
  )
    return unavailable();
  const movements = [
    ...page.matchAll(
      /\b(?:Departed from|Arrived at|Crossed) ([A-Za-z .'-]{2,65})\s*\(([A-Z]{1,5})\) at (\d\d:\d\d) (\d\d-[A-Z][a-z]{2}) \((Delay:\s*(\d{1,2}):([0-5]\d)|On Time)\)/gi,
    ),
  ];
  const motion = movements[0];
  if (!motion || movements.length !== 1 || page.match(/\b(?:Departed from|Arrived at|Crossed)\b/gi)?.length !== 1)
    return unavailable();
  const observed = instant(origin, motion[3]!, motion[4]!);
  if (observed === null || observed > now || now - observed > 15 * minute) return unavailable();

  // Only a starred arrival in the scheduled / expected pair, immediately
  // before the requested station. A departure or a timetable alone cannot trigger.
  const station = stationName(condition.station);
  const code = stationCode(station);
  const byCode = /^[A-Z]{2,5}$/.test(station) && !code;
  const rows = [
    ...page.matchAll(
      /\b(\d\d:\d\d) (\d\d-[A-Z][a-z]{2}) (\d\d:\d\d) (\d\d-[A-Z][a-z]{2})\* (On Time|(?:Delay: )?\d{1,2}:[0-5]\d) ([A-Z][A-Z .'-]{1,62}?) \(?([A-Z]{1,5})\)? PF\b/g,
    ),
  ];
  const candidates = rows.filter((row) =>
    byCode ? row[7] === station : row[7] === code || isStation(row[6]!, station),
  );
  const row = candidates[0];
  if (!row || candidates.length !== 1 || motion[2] === row[7]) return unavailable();
  const plain = (s: string) => sound(s.replace(/\b(?:jn|junction|railway|station)\b/gi, ""));
  if (!byCode && ((code && code !== row[7]) || plain(row[6]!) !== plain(station))) return unavailable();
  const knownCode = stationCode(row[6]!);
  if (knownCode && knownCode !== row[7]) return unavailable();
  const scheduled = instant(origin, row[1]!, row[2]!);
  const eta = instant(origin, row[3]!, row[4]!);
  const offset = /(\d{1,2}):(\d\d)$/.exec(row[5]!);
  const expectedDelay = offset ? Number(offset[1]) * 60 + Number(offset[2]) : 0;
  if (scheduled === null || eta === null || eta <= now || eta - scheduled !== expectedDelay * minute)
    return unavailable();
  if (expectedDelay > 1440) return unavailable();
  if (/^On Time$/i.test(motion[5]!)) return waiting();
  const late = Number(motion[6]) * 60 + Number(motion[7]);
  if (late > 1440) return unavailable();
  const verified = delayAlert(
    { train, from: "", to: "" },
    { answer: "Train " + train + " is " + late + " minutes late.", quotes: [train, starts[0]![0], motion[0]] },
    minutes,
    date,
  );
  if (!verified.met) return late <= minutes ? waiting() : unavailable();
  // A train may recover time. A delay earlier on the route cannot prove
  // that the train is also expected to be late at the requested station.
  if (expectedDelay <= minutes) return waiting();
  const destination = townNamed(station)?.name ?? station;
  const previous = motion[1]!.trim();
  const arrival = local(eta, language) + " " + row[3];
  return {
    state: "met",
    detail: {
      en: `Train ${train} was ${late} minutes late at ${previous}. Expected arrival at ${destination} is ${arrival} IST, ${expectedDelay} minutes late.`,
      te: `${train} రైలు ${previous} వద్ద ${late} నిమిషాలు ఆలస్యంగా నడిచింది. ${destination}కు ${arrival}కి, ${expectedDelay} నిమిషాలు ఆలస్యంగా చేరుతుందని అంచనా.`,
      hi: `ट्रेन ${train}, ${previous} पर ${late} मिनट लेट थी। ${destination} पहुँचने का अनुमानित समय ${arrival} है, यानी ${expectedDelay} मिनट की देरी।`,
    }[language],
  };
}

export async function checkCondition(
  condition: Condition,
  now: number,
  language: Lang,
  open: Open = () => OperatorBrowser.open(undefined, true),
): Promise<Result> {
  if (!Number.isSafeInteger(now) || !["en", "hi", "te"].includes(language)) return unavailable();
  const signal = AbortSignal.timeout(35_000);
  try {
    if (condition.kind === "rain") return await rainCheck(condition, now, language, signal, open);
    const origin = inIndia(condition.originDay ?? isoDay(now), "00:00");
    if (
      !/^\d{5}$/.test(condition.train) ||
      !/^[A-Za-z][A-Za-z .'-]{1,59}$/.test(stationName(condition.station)) ||
      !Number.isInteger(condition.minutes) ||
      condition.minutes < 1 ||
      condition.minutes > 1440 ||
      origin === null ||
      origin > now ||
      now >= origin + 4 * day
    )
      return unavailable();
    const browser = await bounded(open(), signal, (late) => void late.close());
    try {
      const doc = await bounded(livePage(browser, condition.train, isoDay(origin)), signal);
      if (!doc || !doc.url.startsWith(ntes)) return unavailable();
      return trainResult(condition, now, language, origin, doc.text);
    } finally {
      await browser.close();
    }
  } catch {
    return unavailable();
  }
}
