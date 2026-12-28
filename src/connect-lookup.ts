import { setTimeout as wait } from "node:timers/promises";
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
  let runs = await browser.observe();
  // NTES can return an empty shell before inserting the service-day tabs.
  for (
    let retry = 0;
    retry < 4 && runs.url.startsWith(ntes) && typeof runs.text === "string" && !/Start Date\s*:/i.test(runs.text);
    retry++
  ) {
    await wait(350);
    runs = await browser.observe();
  }
  if (!runs.url.startsWith(ntes)) return;
  const exact = calendar(date);
  const matches = (s: string) => s.includes(exact.full) || s === exact.short || s === date;
  const choices = runs.elements.filter(
    (el) =>
      !el.forbidden &&
      (el.options?.some(matches) || (/^(?:button|link|tab|span|div|td|option)$/.test(el.role) && matches(el.label))),
  );
  if (choices.length > 1) return;
  const choice = choices[0];
  if (choice?.options) {
    const options = choice.options.filter(matches);
    if (options.length !== 1) return;
    await browser.select(choice.ref, options[0]!);
  } else if (choice && !compact(runs.text ?? "").includes("Start Date : " + exact.full + " Current Position")) {
    await browser.click(choice.ref);
  }
  // NTES appends the route in batches. Even a matching position can precede
  // the final rows by a second or two. Never act on a partial route table.
  for (let retry = 0; retry <= 12; retry++) {
    const doc = await browser.visibleDocument();
    if (!doc.url.startsWith(ntes)) return;
    const page = compact(doc.text);
    if (!/Train Instances/.test(page) && !/Train Instances/.test(runs.text ?? "")) return doc;
    if (page.includes("Start Date : " + exact.full + " Yet to start")) return;
    if (page.includes("Start Date : " + exact.full + " Current Position") && /\bDSTN\b/.test(page)) return doc;
    if (retry < 12) await wait(350);
  }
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

function delayLabel(value: string): number | null {
  if (value === "On Time") return 0;
  const short = /^([1-9]\d?) Min$/.exec(value);
  if (short) return Number(short[1]) < 60 ? Number(short[1]) : null;
  const long = /^(?:Delay: )?(\d{1,2}):([0-5]\d)(?: Hr)?$/.exec(value);
  if (!long) return null;
  const total = Number(long[1]) * 60 + Number(long[2]);
  return total <= 1440 ? total : null;
}

type Position = { previous: string; code: string; late: number | null; ahead: string };

// The mobile results page repeats the movement in the route table. Match both
// reports before trusting either. The date list is a menu, not evidence of a run.
function routePosition(page: string, origin: number, now: number): Position | null {
  const start = calendar(isoDay(origin)).full;
  const header =
    /\bStart Date : ((?:\d\d-[A-Z][a-z]{2}-\d{4} ){1,12})Start Date : (\d\d-[A-Z][a-z]{2}-\d{4}) Current Position (Departed from|Arrived at|Crossed) ([A-Z .'-]{2,65}?)\s*\(([A-Z]{1,5})\) at (\d\d:\d\d) (\d\d-[A-Z][a-z]{2})(?: \((Delay: \d{1,2}:[0-5]\d|On Time)\))? Last Updates On (\d\d-[A-Z][a-z]{2}-\d{4}) (\d\d:\d\d) Refresh\b/.exec(
      page,
    );
  if (
    !header ||
    header[2] !== start ||
    header[1]!.split(" ").filter((d) => d === start).length !== 1 ||
    page.match(/Start Date\s*:/gi)?.length !== 2 ||
    page.match(/\bCurrent Position\b/gi)?.length !== 1 ||
    page.match(/\bLast Updates On\b/gi)?.length !== 1 ||
    page.match(/\b(?:Departed from|Arrived at|Crossed)\b/gi)?.length !== 2
  )
    return null;
  const [, , , event, location, code, time, dayLabel, reported, updatedDay, updatedTime] = header;
  const measured = instant(origin, time!, dayLabel!);
  const updated = instant(origin, updatedTime!, updatedDay!.slice(0, 6));
  if (
    measured === null ||
    updated === null ||
    calendar(isoDay(updated)).full !== updatedDay ||
    measured > updated ||
    updated > now ||
    now - measured > 15 * minute
  )
    return null;
  const route = page.slice(header.index + header[0].length);
  const repeat =
    /\b(Departed from|Arrived at|Crossed) ([A-Z .'-]{2,65}?)\s*\(([A-Z]{1,5})\) on (\d\d-[A-Z][a-z]{2}-\d{4}) (\d\d:\d\d)(?: \((Delay:? \d{1,2}:[0-5]\d|On Time)\))? Upcoming Station\b/.exec(
      route,
    );
  if (
    !repeat ||
    repeat[1] !== event ||
    repeat[2] !== location ||
    repeat[3] !== code ||
    repeat[4] !== calendar(isoDay(measured)).full ||
    repeat[5] !== time ||
    repeat[6]?.replace("Delay ", "Delay: ") !== reported
  )
    return null;
  const ahead = route.slice(repeat.index + repeat[0].length);
  const before = route.slice(0, repeat.index).trim();
  if (reported) {
    const late = delayLabel(reported);
    if (late === null || /\bUpdated on\b/i.test(route)) return null;
    return { previous: location!, code: code!, late, ahead };
  }
  // Passing a non-stopping station gives a position, but no measured delay.
  // Only use the last actual departure immediately before that position.
  const marker = / Updated on (\d\d-[A-Z][a-z]{2}-\d{4}) (\d\d:\d\d) ([A-Z .'-]{2,65}) - ([A-Z]{1,5}) \d+ KMs$/.exec(
    before,
  );
  if (
    !marker ||
    marker[1] !== updatedDay ||
    marker[2] !== updatedTime ||
    marker[3] !== location ||
    marker[4] !== code ||
    route.match(/\bUpdated on\b/gi)?.length !== 1
  )
    return null;
  const last =
    / ([A-Z][A-Z .'-]{1,62}?) ([A-Z]{1,5}) PF \d+(?: Coach Position)? (?:\d+ KMs|SRC) ⇓ Non-Stopping Stations (\d\d:\d\d) (\d\d-[A-Z][a-z]{2}) (\d\d:\d\d) (\d\d-[A-Z][a-z]{2}) (On Time|\d{1,2} Min|\d{1,2}:\d\d Hr)$/.exec(
      before.slice(0, marker.index),
    );
  if (!last) return null;
  const planned = instant(origin, last[3]!, last[4]!);
  const actual = instant(origin, last[5]!, last[6]!);
  const late = delayLabel(last[7]!);
  if (
    late === null ||
    planned === null ||
    actual === null ||
    actual > measured ||
    actual - planned !== late * minute ||
    last[2] === code
  )
    return null;
  return { previous: last[1]!, code: code!, late: now - actual <= 15 * minute ? late : null, ahead };
}

function singlePosition(page: string, train: string, origin: number, now: number): Position | null {
  const starts = [...page.matchAll(/\bStart Date\s*:\s*(\d\d-[A-Za-z]{3}-\d{4})\b/g)];
  const date = isoDay(origin);
  if (starts.length !== 1 || page.match(/\bStart Date\s*:/gi)?.length !== 1 || starts[0]![1] !== calendar(date).full)
    return null;
  const motion =
    /\b(?:Departed from|Arrived at|Crossed) ([A-Za-z .'-]{2,65})\s*\(([A-Z]{1,5})\) at (\d\d:\d\d) (\d\d-[A-Z][a-z]{2}) \((Delay:\s*\d{1,2}:[0-5]\d|On Time)\)/.exec(
      page,
    );
  if (!motion || page.match(/\b(?:Departed from|Arrived at|Crossed)\b/gi)?.length !== 1) return null;
  const observed = instant(origin, motion[3]!, motion[4]!);
  const late = delayLabel(motion[5]!);
  if (observed === null || observed > now || now - observed > 15 * minute || late === null) return null;
  if (
    late > 0 &&
    !delayAlert(
      { train, from: "", to: "" },
      { answer: "Train " + train + " is " + late + " minutes late.", quotes: [train, starts[0]![0], motion[0]] },
      0,
      date,
    ).met
  )
    return null;
  return { previous: motion[1]!.trim(), code: motion[2]!, late, ahead: page.slice(motion.index + motion[0].length) };
}

function trainResult(condition: Train, now: number, language: Lang, origin: number, text: string): Result {
  const { train, minutes } = condition;
  const ids = new Set(text.match(/\b\d{5}\b/g));
  const page = compact(text);
  if (
    ids.size !== 1 ||
    !ids.has(train) ||
    !/^(?:Train\s*(?:No\.?|Number)?\s*:?\s*)?\d{5}\b|\(\d{5}\)/im.test(text) ||
    /\b(?:cancelled|canceled|diverted|terminated|rescheduled|not running|not yet started|not departed|not arrived)\b/i.test(
      page,
    )
  )
    return unavailable();
  const position = /\bCurrent Position\b/i.test(page)
    ? routePosition(page, origin, now)
    : singlePosition(page, train, origin, now);
  if (!position) return unavailable();
  const { late, previous, ahead } = position;

  // Only a starred arrival in the scheduled / expected pair, immediately
  // before the requested station. A departure or a timetable alone cannot trigger.
  const station = stationName(condition.station);
  const code = stationCode(station);
  const byCode = /^[A-Z]{2,5}$/.test(station) && !code;
  const rows = [
    ...ahead.matchAll(
      /\b(\d\d:\d\d) (\d\d-[A-Z][a-z]{2}) (\d\d:\d\d) (\d\d-[A-Z][a-z]{2})\* (On Time|\d{1,2} Min|(?:Delay: )?\d{1,2}:[0-5]\d(?: Hr)?) ([A-Z][A-Z .'-]{1,62}?) \(?([A-Z]{1,5})\)? PF\b/g,
    ),
  ];
  const candidates = rows.filter((row) =>
    byCode ? row[7] === station : row[7] === code || isStation(row[6]!, station),
  );
  const row = candidates[0];
  if (!row || candidates.length !== 1 || position.code === row[7]) return unavailable();
  const plain = (s: string) => sound(s.replace(/\b(?:jn|junction|railway|station)\b/gi, ""));
  if (!byCode && ((code && code !== row[7]) || plain(row[6]!) !== plain(station))) return unavailable();
  const knownCode = stationCode(row[6]!);
  if (knownCode && knownCode !== row[7]) return unavailable();
  const scheduled = instant(origin, row[1]!, row[2]!);
  const eta = instant(origin, row[3]!, row[4]!);
  const expectedDelay = delayLabel(row[5]!);
  if (
    scheduled === null ||
    eta === null ||
    eta <= now ||
    expectedDelay === null ||
    eta - scheduled !== expectedDelay * minute
  )
    return unavailable();
  // A train may recover time. An old departure alone cannot trigger the alert.
  if (expectedDelay <= minutes) return waiting();
  if (late === null) return unavailable();
  if (late <= minutes) return waiting();
  const destination = townNamed(station)?.name ?? station;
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
