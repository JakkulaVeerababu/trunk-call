import { inIndia } from "../when.ts";
import { distance } from "./letters.ts";
import { sound } from "./sound.ts";
import { isStation, serves, type TrainWanted, trainName } from "./trains.ts";

interface Evidence {
  answer: string;
  quotes: string[];
}

const compact = (s: string) => s.replace(/\s+/g, " ").trim();
const trainId = (s: string) => /\b\d{5}\b/.exec(s)?.[0];
const clock = /\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g;
const firstTime = (s: string) => s.match(clock)?.[0]?.padStart(5, "0");
const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A train name is not unique. Bind the number to a named heading rather than a number elsewhere on the page. */
function matchesService(wanted: TrainWanted, text: string, number: string): boolean {
  const expected = trainId(wanted.train);
  if ((expected && expected !== number) || !text.match(/\b\d{5}\b/g)?.includes(number)) return false;
  const name = sound(trainName(wanted.train.replace(/\d+/g, "")));
  if (!name) return !!expected;
  const at = text.indexOf(number);
  const context = text.slice(Math.max(0, at - 75), at + 70);
  if (/\b(mail|main)\b/i.test(wanted.train) && !/\bmail\b/i.test(context)) return false;
  if (/\bexpress\b/i.test(wanted.train) && /\bmail\b/i.test(context) && !/\bexp(?:ress)?\b/i.test(context))
    return false;
  // Railway tables shorten and respell names: SHTBDI, GOUTAMI for Gautami.
  const words = context
    .replace(/\bSHTBDI\b/gi, "Shatabdi")
    .replace(/\bRJDHNI\b/gi, "Rajdhani")
    .replace(/\bEXP\b/gi, "Express")
    .split(/[^A-Za-z]+/)
    .filter(Boolean);
  if (sound(words.join(" ")).includes(name)) return true;
  const most = name.length < 6 ? 0 : Math.max(1, Math.floor(name.length * 0.2));
  return words.some((_, start) =>
    [1, 2, 3].some((count) => {
      const seen = sound(words.slice(start, start + count).join(" "));
      return seen[0] === name[0] && distance(seen, name) <= most;
    }),
  );
}

type Stop = { station: string; raw: string; km: number; time?: string; day: number };

/** Parse station rows from visible timetable text, including tables split into individual cells by Chromium. */
function stops(text: string): Stop[] {
  const rows: Stop[] = [];
  // Chromium joins adjacent distance and platform cells as "0 kmsPlatform: 5".
  // Keep the exact cell text for the quote verifier.
  const marks = [...text.matchAll(/\b(\d{1,5}(?:\.\d+)?)\s*kms?(?=\b|Platform\b)/gi)];
  let previous = 0;
  for (const [i, mark] of marks.entries()) {
    const before = text.slice(previous, mark.index);
    const label = before
      .trim()
      .split(/\(Day\s+\d+\)|[|•\n]|\b(?:Scheduled|Distance|Daily|Departure)\b|\b\d{1,3}\s+(?=[A-Z]{2,5} )/i)
      .at(-1)!
      .trim();
    const station = label
      .replace(/^\d+\s+/, "")
      .slice(-75)
      .trim();
    previous = mark.index + mark[0].length;
    const tail = text.slice(previous, Math.min(marks[i + 1]?.index ?? text.length, previous + 230));
    // The two cells can be stacked: A D <arrival> <departure>. A lone time
    // after this pair is an arrival, never sufficient evidence for departure.
    const departure = /\bA\s+D\s+/i.test(tail)
      ? /\bA\s+D\s+(?:Source|\d{1,2}:\d\d)\s*\(Day\s+\d+\)\s+(\d{1,2}:\d\d)\b\s*\(Day\s+(\d+)\)/i.exec(tail)
      : /\b(?:D(?:ep(?:arture)?)?[:.]?\s+(?:Source\s*(?:\(Day\s+\d+\))?\s*)?|Source\s*(?:\(Day\s+\d+\))?\s*)(\d{1,2}:\d\d)\b(?:\s*\(Day\s+(\d+)\))?/i.exec(
          tail,
        );
    const end = departure ? departure.index + departure[0].length : 0;
    const time = departure && !/\bDestination\b/i.test(tail.slice(0, end + 25)) ? firstTime(departure[1]!) : undefined;
    const km = Number(mark[1]);
    const day = Number(departure?.[2] ?? (km === 0 ? 1 : 0));
    rows.push({ station, km, raw: station + " " + mark[0] + tail.slice(0, end), day, time });
  }
  return rows;
}

/** Every stop that can be meant. A big city often has two, such as KSR Bengaluru and Bengaluru Cantonment. */
function boardings(rows: Stop[], from: string): Stop[] {
  const plain = rows.filter((row) => {
    const words = row.station.replace(/\b(JUNCTION|JN|RAILWAY|STATION)\b/gi, "").trim();
    return [words, words.replace(/^[A-Z]{2,5}\s+/, "")].some((place) => sound(place) === sound(from));
  });
  if (plain.length) return plain.length === 1 ? plain : [];
  const exact = rows.filter((row) => isStation(row.station, from));
  if (exact.length) return exact;
  return rows.filter((row) => serves(row.station.replace(/^[A-Z]{2,5}\s+/, ""), from) || serves(row.station, from));
}

/** The first of them that the train leaves from. */
const boarding = (rows: Stop[], from: string): Stop | undefined => {
  const all = boardings(rows, from);
  return all.find((row) => row.time) ?? all[0];
};

/** Without a destination, a train whose last stop is their own city is the incoming one. */
const endsIn = (train: TrainWanted, rows: Stop[]) =>
  !train.to && rows.length > 1 && boardings(rows, train.from).includes(rows.at(-1)!);

const scheduleDays = (text: string) =>
  /\bRunning Days\s*:?\s*(?:Daily|(?:(?:Sun(?:day)?|Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?)\b[,\s]*)+)/i
    .exec(text)?.[0]
    .trim();

function runsOn(when: number, schedule: string, day: number): boolean {
  if (/\bdaily\b/i.test(schedule)) return true;
  if (day < 1) return false;
  const origin = new Date(when + 19_800_000 - (day - 1) * 86_400_000);
  return schedule
    .slice(12)
    .split(/[\s,]+/)
    .some((d) => d.slice(0, 3).toLowerCase() === days[origin.getUTCDay()]!.toLowerCase());
}

function wayMatches(train: TrainWanted, row: Stop, rows: Stop[], text: string) {
  if (!train.to) return true;
  const end = boardings(rows, train.to).at(-1);
  if (end) return end.km > row.km;
  // A saved quote may only contain the route heading and the boarding row.
  return (
    /\bto\b/i.test(text) &&
    serves(
      text
        .split(/\bto\b/i)[1]
        ?.split(/(?:\(|Running Days|\d+ kms?)/i)[0]
        ?.trim() ?? "",
      train.to,
    )
  );
}

/** A narrow shortcut for a known timetable. Unfamiliar layouts stay with the normal browser operator. */
export function timetableAnswer(train: TrainWanted, page: string, url: string): Evidence | null {
  const number = /^https:\/\/etrain\.info\/train\/[\w-]+-(\d{5})\/schedule(?:\?|#|\/|$)/i.exec(url)?.[1];
  if (!number || !train.from) return null;
  const text = compact(page);
  const at = text.indexOf("(" + number + ")");
  if (at < 0) return null;
  const header =
    page
      .split(/\r?\n/)
      .map(compact)
      .find((line) => line.endsWith("(" + number + ")") && /^[A-Za-z][A-Za-z .-]{1,52}\(\d{5}\)$/.test(line)) ??
    text.slice(Math.max(0, at - 58), at + 7).match(/[A-Za-z][A-Za-z .-]{1,52}\(\d{5}\)$/)?.[0];
  const runs = scheduleDays(text);
  if (!header || !runs || !matchesService(train, header, number)) return null;
  const rows = stops(text);
  const row = boarding(rows, train.from);
  if (!row?.time || !row.station || !wayMatches(train, row, rows, text)) return null;
  if (endsIn(train, rows)) return null;
  if (rows.length < 2 || rows[0]?.km !== 0 || rows.some((r, i) => i && r.km < rows[i - 1]!.km)) return null;
  const end = train.to ? boardings(rows, train.to).at(-1) : undefined;
  if (train.to && !end) return null;
  const quotes = [header, runs, row.raw];
  if (end) quotes.push(end.raw);
  return {
    answer:
      spokenName(header) +
      ", train " +
      number +
      ", leaves " +
      spokenStation(row.station, train.from) +
      " at " +
      row.time +
      ". " +
      daysInWords(runs),
    quotes,
  };
}

const titled = (name: string) => name.toLowerCase().replace(/(^|[\s.-])\p{L}/gu, (letter) => letter.toUpperCase());

/** "SBC KSR BANGALORE CY JN" is said as KSR Bangalore City Junction in Bengaluru, for someone who asked about Bengaluru. */
function spokenStation(row: string, from: string): string {
  const name = titled(row.replace(/^[A-Z]{2,5}\s+(?=[A-Z]{3})/, ""))
    .replace(/\bKsr\b/, "KSR")
    .replace(/\bMgr\b/, "MGR")
    .replace(/\bCy\b/, "City")
    .replace(/\bJn\b/, "Junction")
    .replace(/\bCantt?\b/, "Cantonment");
  return name.toLowerCase().includes(from.trim().toLowerCase()) ? name : `${name} in ${titled(from.trim())}`;
}

/** "CHARMINAR EXP (12760)" is said as Charminar Express. */
const spokenName = (header: string) =>
  titled(header.replace(/\s*\(\d{5}\)$/, ""))
    .replace(/\bExp\b/, "Express")
    .replace(/\b(?:Sf|Sup)\b/, "Superfast")
    .replace(/\bSpl\b/, "Special")
    .replace(/\bPass\b/, "Passenger");

const WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
function daysInWords(runs: string): string {
  if (/daily/i.test(runs)) return "It runs daily.";
  const days = WEEK.filter((day) => new RegExp("\\b" + day.slice(0, 3), "i").test(runs.replace(/^Running Days/i, "")));
  return days.length ? "It runs on " + days.join(", ") + "." : runs + ".";
}

/** Applies equally to a direct timetable and to a model-selected fallback page. */
export function departureProblem(train: TrainWanted, evidence: Evidence, pageText?: string): string | null {
  const { answer, quotes } = evidence;
  const text = quotes.map(compact).join("\n");
  const number = trainId(answer);
  if (!number || !matchesService(train, text, number))
    return "Quote the requested train name and number together and include the number in the answer.";
  if (/\b(delay|running status|start date|departed from)\b/i.test(text))
    return "This is live running information. Open the scheduled timetable.";
  const rows = stops(text);
  const row = boarding(rows, train.from);
  if (!row?.time || !wayMatches(train, row, rows, text))
    return "Quote the requested boarding station, distance, departure cell and day of run in route order. Avoid the reverse service or final stop.";
  const platform = (line: string) =>
    /(?:\b|kms?)platform\s*(?:no\.?|number)?\s*[:#]?\s*([0-9]+[a-z]?)\b/i.exec(line)?.[1]?.toUpperCase();
  const claim = platform(answer);
  if (claim && claim !== platform(row.raw)) return "Quote the platform in this station's own row.";
  if (pageText) {
    const pageRows = stops(pageText.replace(/[^\S\n]+/g, " "));
    if (endsIn(train, pageRows)) return "This train ends in that city. Open the train that leaves from there.";
    // The answer may use any station of that city, as long as it is that station's own row.
    const pageRow = boardings(pageRows, train.from).find((one) => one.km === row.km);
    if (
      !pageRow ||
      row.km !== pageRow.km ||
      pageRow.time !== row.time ||
      pageRow.day !== row.day ||
      !wayMatches(train, pageRow, pageRows, pageText)
    )
      return "The time quoted belongs to a different row. Read the boarding station's D cell.";
    if (claim && claim !== platform(pageRow.raw))
      return "Only quote a scheduled platform shown in this station's own row.";
  }
  const leaves = /\b(?:departs?|departure|leaves?|leaving)\b/i.exec(answer);
  const after = leaves ? answer.slice(leaves.index) : "";
  const stated = firstTime(after);
  const location = after.split(/\b(?:to|for|towards?)\b/i)[0] ?? "";
  const stations = [row.station, row.station.replace(/^[A-Z]{2,5}\s+/, "")];
  const atStation = location && (isStation(location, train.from) || stations.some((name) => isStation(location, name)));
  if (stated !== row.time || !atStation)
    return "State the boarding station and its scheduled departure in 24-hour time, not the arriving time.";
  return null;
}

export function departureReminder(
  train: TrainWanted,
  evidence: Evidence,
  date: string,
  leadMinutes: number,
  now = Date.now(),
) {
  if (
    !train.from ||
    !Number.isInteger(leadMinutes) ||
    leadMinutes < 1 ||
    leadMinutes > 1440 ||
    departureProblem(train, evidence)
  )
    return null;
  const text = evidence.quotes.map(compact).join("\n");
  const row = boarding(stops(text), train.from)!;
  const runs = scheduleDays(text);
  const departureAt = inIndia(date, row.time!);
  if (!departureAt || !runs || !runsOn(departureAt, runs, row.day)) return null;
  const at = departureAt - leadMinutes * 60_000;
  return at > now ? { at, departureAt, trainNumber: trainId(evidence.answer)!, station: row.station } : null;
}

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A delay has to be labelled. Never mistake the train number or a clock reading for minutes late. */
function delayMinutes(text: string): number | null {
  const values: number[] = [];
  // Otherwise the minutes in “one hour 20 minutes late” look like the entire delay.
  if (/\b(?:hours?|hrs?|h)\b/i.test(text)) return null;
  for (const m of text.matchAll(/\b(?:delay(?:ed)?|late)\s*(?:by|of|is)?\s*[:=]?\s*(\d{1,2}):([0-5]\d)\b/gi))
    values.push(Number(m[1]) * 60 + Number(m[2]));
  for (const m of text.matchAll(
    /\b(?:delay(?:ed)?|late)\s*(?:by|of|is)?\s*[:=]?\s*(\d{1,4})\s*(?:mins?|minutes?)\b|\b(\d{1,4})[\s-]*(?:mins?|minutes?)\s+(?:late|delay)\b/gi,
  ))
    values.push(Number(m[1] ?? m[2]));
  return values.length && values.every((v) => v === values[0]) ? values[0]! : null;
}

/** date is the date the train started its run in India, even on overnight journeys. */
export function delayAlert(
  train: TrainWanted,
  evidence: Evidence,
  thresholdMinutes: number,
  date: string,
): { met: boolean; note: string } {
  const missing = { met: false, note: "No unambiguous live delay for this service and start date." };
  const number = trainId(train.train);
  if (!number || inIndia(date, "00:00") === null || !Number.isInteger(thresholdMinutes) || thresholdMinutes < 0)
    return missing;
  const text = compact(evidence.quotes.join(" "));
  const ids = new Set(text.match(/\b\d{5}\b/g));
  if (
    ids.size !== 1 ||
    !ids.has(number) ||
    trainId(evidence.answer) !== number ||
    /\b(?:cancelled|canceled|on time|not (?:delayed|late)|scheduled delay|expected delay|predicted delay)\b/i.test(
      text + " " + evidence.answer,
    )
  )
    return missing;
  const [y, m, d] = date.split("-");
  const origins = text.matchAll(
    /\b(?:start date|started(?: on)?|origin date|journey start date|train start date)\s*:?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[- /](?:[a-z]+|\d{2})[- /]\d{4})\b/gi,
  );
  let confirmedDate = false;
  for (const match of origins) {
    const origin = match[1]!;
    const [day, month, year] = origin.split(/[- /]/);
    const rightMonth =
      Number(month) === Number(m) || month!.slice(0, 3).toLowerCase() === months[Number(m) - 1]?.toLowerCase();
    if (origin !== date && !(Number(day) === Number(d) && rightMonth && year === y)) return missing;
    confirmedDate = true;
  }
  if (!confirmedDate) return missing;
  const delay = delayMinutes(text);
  if (delay === null || delay > 1440 || delayMinutes(evidence.answer) !== delay) return missing;
  return { met: delay > thresholdMinutes, note: "Train " + number + " on " + date + " is " + delay + " minutes late." };
}
