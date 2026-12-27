import { sound } from "./sound.ts";
import type { StartPage } from "./trains.ts";

/** The trains from one city to another. One page lists all of them, with times and running days. */
export interface Route {
  from: string;
  to: string;
}

/** Codes of the main stations. The page for a main station includes the other stations of that city. */
const CODES = `Visakhapatnam VSKP, Vijayawada BZA, Guntur GNT, Tirupati TPTY, Kurnool KRNT, Nellore NLR, Rajahmundry RJY, Kakinada CCT, Kadapa HX, Anantapur ATP, Chittoor CTO, Ongole OGL, Eluru EE, Srikakulam CHE, Vizianagaram VZM, Machilipatnam MTM, Madanapalle MPL, Hindupur HUP, Tenali TEL, Nandyal NDL, Adoni AD, Bhimavaram BVRT, Narasaraopet NRT, Puttaparthi SSPN, Renigunta RU, Gudur GDR, Guntakal GTL, Samalkot SLO, Tuni TUNI, Tadepalligudem TDD,
Hyderabad HYB, Secunderabad SC, Kacheguda KCG, Warangal WL, Kazipet KZJ, Karimnagar KRMR, Nizamabad NZB, Khammam KMT, Nalgonda NLDA, Mahbubnagar MBNR, Adilabad ADB, Ramagundam RDM,
Bengaluru SBC, Bangalore SBC, Yesvantpur YPR, Mysuru MYS, Mysore MYS, Hubballi UBL, Hubli UBL, Mangaluru MAQ, Mangalore MAQ, Belagavi BGM, Kalaburagi KLBG, Gulbarga KLBG, Davanagere DVG, Ballari BAY, Shivamogga SMET, Vijayapura BJP, Tumakuru TK, Raichur RC, Bidar BIDR, Hassan HAS, Udupi UD,
Chennai MAS, Coimbatore CBE, Madurai MDU, Tiruchirappalli TPJ, Trichy TPJ, Salem SA, Tirunelveli TEN, Katpadi KPD, Vellore KPD, Erode ED, Thoothukudi TN, Thanjavur TJ, Dindigul DG, Nagercoil NCJ, Kanyakumari CAPE, Rameswaram RMM, Karur KRR,
Thiruvananthapuram TVC, Trivandrum TVC, Kochi ERS, Ernakulam ERS, Kozhikode CLT, Thrissur TCR, Kollam QLN, Palakkad PGT, Alappuzha ALLP, Kottayam KTYM, Kannur CAN,
Mumbai CSMT, Pune PUNE, Nagpur NGP, Nashik NK, Solapur SUR, Kolhapur KOP, Amravati AMI, Nanded NED, Akola AK, Jalgaon JL, Latur LUR, Shirdi SNSI, Satara STR, Sangli SLI,
Ahmedabad ADI, Surat ST, Vadodara BRC, Rajkot RJT, Bhavnagar BVC, Jamnagar JAM, Junagadh JND, Bhuj BHUJ, Dwarka DWK,
Jaipur JP, Jodhpur JU, Udaipur UDZ, Kota KOTA, Ajmer AII, Bikaner BKN, Alwar AWR, Jaisalmer JSM, Bharatpur BTE,
Lucknow LKO, Kanpur CNB, Varanasi BSB, Agra AGC, Prayagraj PRYJ, Allahabad PRYJ, Meerut MTC, Ghaziabad GZB, Gorakhpur GKP, Bareilly BE, Aligarh ALJN, Moradabad MB, Mathura MTJ, Ayodhya AY,
Patna PNBE, Gaya GAYA, Muzaffarpur MFP, Bhagalpur BGP, Darbhanga DBG, Bhopal BPL, Indore INDB, Jabalpur JBP, Gwalior GWL, Ujjain UJN, Satna STA,
Kolkata HWH, Howrah HWH, Sealdah SDAH, Siliguri NJP, Durgapur DGR, Asansol ASN, Bhubaneswar BBS, Cuttack CTC, Puri PURI, Rourkela ROU, Sambalpur SBP, Berhampur BAM,
Ludhiana LDH, Amritsar ASR, Jalandhar JUC, Patiala PTA, Bathinda BTI, Gurugram GGN, Faridabad FDB, Hisar HSR, Rohtak ROK, Karnal KUN, Panipat PNP, Ambala UMB, Chandigarh CDG,
Ranchi RNC, Jamshedpur TATA, Tatanagar TATA, Dhanbad DHN, Bokaro BKSC, Raipur R, Bilaspur BSP, Durg DURG, Dehradun DDN, Haridwar HW, Guwahati GHY, Dibrugarh DBRG, Jammu JAT, Delhi NDLS, New Delhi NDLS, Margao MAO, Puducherry PDY`;
const codes = new Map(
  CODES.split(/,\s*/).map((one) => {
    const at = one.lastIndexOf(" ");
    return [sound(one.slice(0, at)), one.slice(at + 1)] as const;
  }),
);
export const stationCode = (city: string): string | undefined =>
  codes.get(sound(city.replace(/\b(junction|jn|station|railway|city|central)\b/gi, "")));

/** Other stations of the big cities, as people call them. */
const STATIONS: Record<string, string> = {
  ANVT: "Anand Vihar",
  DLI: "Old Delhi",
  NZM: "Hazrat Nizamuddin",
  DEE: "Delhi Sarai Rohilla",
  SC: "Secunderabad",
  HYB: "Hyderabad Deccan",
  KCG: "Kacheguda",
  LPI: "Lingampalli",
  CHZ: "Cherlapalli",
  HWH: "Howrah",
  SDAH: "Sealdah",
  KOAA: "Kolkata Chitpur",
  SHM: "Shalimar",
  SRC: "Santragachi",
  LTT: "Lokmanya Tilak Terminus",
  BDTS: "Bandra Terminus",
  MMCT: "Mumbai Central",
  DR: "Dadar",
  PNVL: "Panvel",
  TNA: "Thane",
  MS: "Chennai Egmore",
  TBM: "Tambaram",
  PER: "Perambur",
  YPR: "Yesvantpur",
  SMVB: "SMVT Bengaluru",
  KJM: "Krishnarajapuram",
  ERN: "Ernakulam Town",
  KCVL: "Kochuveli",
  MAJN: "Mangaluru Junction",
  LJN: "Lucknow Junction",
  ASH: "Aishbagh",
  GTNR: "Gomti Nagar",
  BCY: "Varanasi City",
  BSBS: "Banaras",
  PPTA: "Patliputra",
  RJPB: "Rajendra Nagar",
  DNR: "Danapur",
  RKMP: "Rani Kamalapati",
  SBIB: "Sabarmati",
  UDN: "Udhna",
  KYQ: "Kamakhya",
  PCOI: "Prayagraj Chheoki",
  CPA: "Kanpur Anwarganj",
  AF: "Agra Fort",
  DVD: "Duvvada",
  GMC: "Govindpuri",
};
/** People know these stations by a name that is not the city's, so the name is always said. */
const OWN_NAME: Record<string, string> = {
  HWH: "Howrah",
  KPD: "Katpadi",
  NJP: "New Jalpaiguri",
  ERS: "Ernakulam Junction",
  SC: "Secunderabad",
  TATA: "Tatanagar",
};

export interface TrainRow {
  number: string;
  name: string;
  from: string;
  departs: string;
  to: string;
  arrives: string;
  minutes: number;
  days: boolean[];
  row: string;
}

/** One line of the list: number, name, from, departure, to, arrival, duration, and Y or X for Sunday to Saturday. */
export function trainRows(text: string): TrainRow[] {
  return text.split("\n").flatMap((line) => {
    const m =
      /^\s*(\d{5})\s+(\S.*?)\s+([A-Z]{1,5})\s+(\d{2}:\d{2})\s+([A-Z]{1,5})\s+(\d{2}:\d{2})\s+(\d{1,3}):(\d{2})\s?H\s+((?:[YX]\s+){6}[YX])/.exec(
        line.replace(/\s+/g, " "),
      );
    return m
      ? [
          {
            number: m[1]!,
            name: m[2]!,
            from: m[3]!,
            departs: m[4]!,
            to: m[5]!,
            arrives: m[6]!,
            minutes: Number(m[7]) * 60 + Number(m[8]),
            days: m[9]!.split(" ").map((one) => one === "Y"),
            row: m[0].trim(),
          },
        ]
      : [];
  });
}

const WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAY = 24 * 60;
/** Minutes of the day. The night goes on until four in the morning. */
const PARTS: [RegExp, string, number, number][] = [
  [/\bmorning\b/i, "in the morning", 4 * 60, 12 * 60],
  [/\bafternoon\b/i, "in the afternoon", 12 * 60, 17 * 60],
  [/\bevening\b/i, "in the evening", 17 * 60, 21 * 60],
  [/\b(?:night|tonight)\b/i, "at night", 21 * 60, 28 * 60],
];
const clock = (minutes: number) => `${String(Math.floor((minutes % DAY) / 60)).padStart(2, "0")}:00`;
const minuteOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const cityOf = new Map([
  ...CODES.split(/,\s*/)
    .toReversed()
    .map((one) => [one.slice(one.lastIndexOf(" ") + 1), one.slice(0, one.lastIndexOf(" "))] as const),
  ...Object.entries(STATIONS),
]);
/** "VSKP LTT EXPRESS" is the Visakhapatnam Lokmanya Tilak Terminus Express. Nobody knows the codes by ear. */
const spokenName = (name: string) =>
  name
    .split(/\s+/)
    .map(
      (word) =>
        ({
          EXP: "Express",
          EXPRES: "Express",
          EXPRESS: "Express",
          SF: "Superfast",
          SPL: "Special",
          AC: "AC",
          INTRCITY: "Intercity",
        })[word] ??
        (word.length > 2 ? cityOf.get(word) : undefined) ??
        word[0] + word.slice(1).toLowerCase(),
    )
    .join(" ");

/** Words that ask for nothing beyond the day and the time of day. */
const PLAIN =
  /\b(?:what|which|when|is|are|the|a|an|there|any|of|for|in|at|on|do|does|and|i|we|can|could|me|please|tell|show|find|list|give|check|trains?|railway|station|junction|city|from|to|between|leaves?|leaving|departs?|departing|departures?|goes|go|going|gets?|take|catch|travel|runs?|times?|timings?|schedules?|timetable|available|early|late|first|earliest|last|next|now|today|tonight|tomorrow|morning|afternoon|evening|night|day|after|(?:sun|mon|tues|wednes|thurs|fri|satur)day)\b/gi;

/** How many days from today they mean, or null when it is not one single day of the next week. */
function dayMeant(goal: string, local: Date): { ahead: number; named: boolean } | null {
  let rest = goal.toLowerCase();
  const meant = new Set<number>();
  rest = rest
    .replace(/\bday after tomorrow\b/g, () => (meant.add(2), " "))
    .replace(/\btomorrow\b/g, () => (meant.add(1), " "))
    .replace(/\b(?:today|tonight|now)\b/g, () => (meant.add(0), " "));
  rest = rest.replace(
    /\b(\d{1,2})(?:st|nd|rd|th)? (?:of )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?: 20\d{2})?\b/g,
    (_all, date: string, month: string) => {
      const found = Array.from({ length: 7 }, (_, ahead) => ahead).find((ahead) => {
        const day = new Date(local.getTime() + ahead * 86_400_000);
        return day.getUTCDate() === Number(date) && MONTHS[day.getUTCMonth()]!.toLowerCase().startsWith(month);
      });
      meant.add(found ?? -1);
      return " ";
    },
  );
  for (const [index, day] of WEEK.entries())
    if (new RegExp(`\\b${day}\\b`, "i").test(rest)) {
      const ahead = (index - local.getUTCDay() + 7) % 7;
      // "Tomorrow, Monday 28 December" is one day. "Next Monday" is not always the first one to come.
      if (new RegExp(`\\bnext ${day}\\b`, "i").test(rest)) return null;
      meant.add(ahead);
    }
  if (/\d|\bafter\b/.test(rest)) return null;
  const [ahead] = meant;
  if (meant.size > 1 || ahead === -1) return null;
  return { ahead: ahead ?? 0, named: ahead !== undefined };
}

/** Up to two trains, which is what one can remember on the phone, for the day and the time of day they asked about. Null for any question that asks more than that. */
export function betweenAnswer(
  route: Route,
  goal: string,
  text: string,
  now = new Date(),
): { answer: string; quotes: string[]; why: string } | null {
  const heading = text
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .find((line) => /^Trains from .+ to .+/i.test(line));
  const rows = trainRows(text);
  if (!heading || !rows.length) return null;
  const local = new Date(now.getTime() + 5.5 * 3_600_000);
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  const day = dayMeant(goal, local);
  const cities = new RegExp(`\\b(?:${[...`${route.from} ${route.to}`.matchAll(/[A-Za-z]+/g)].join("|")})\\b`, "gi");
  // "Which train reaches Delhi in the morning" asks about the arrival, which is another question.
  const simple = PARTS.some(([words]) => words.test(goal))
    ? goal
    : goal.replace(/\b(?:arrives?|arriving|arrival|reach(?:es)?)\b/gi, " ");
  const beyond = simple
    .replace(/\b\d{1,2}(?:st|nd|rd|th)? (?:of )?[A-Z][a-z]+(?: 20\d{2})?\b/g, " ")
    .replace(cities, " ")
    .replace(PLAIN, " ")
    .replace(/[^A-Za-z0-9]+/g, "");
  const parts = PARTS.filter(([words]) => words.test(goal));
  if (!day || beyond || parts.length > 1) return null;
  const [, when, starts, ends] = parts[0] ?? [null, "", 0, DAY];
  // Every departure of that day, and of the hours after midnight when they ask about the night.
  const leaving = (ahead: number) =>
    [ahead, ahead + 1].flatMap((date) =>
      rows.flatMap((row) => {
        const at = minuteOf(row.departs) + (date - ahead) * DAY;
        return row.days[(local.getUTCDay() + date) % 7] && at >= starts && at < ends && ahead * DAY + at > minute
          ? [{ row, at, date }]
          : [];
      }),
    );
  let { ahead } = day;
  let found = leaving(ahead);
  // "The morning train", asked in the afternoon, is tomorrow's.
  if (!found.length && !day.named) found = leaving((ahead = 1));
  if (!found.length) return null;
  const station = (code: string, main: string | undefined, city: string) =>
    (OWN_NAME[code] ?? (code === main ? city : STATIONS[code])) || null;
  const byTime = found.toSorted((a, b) => a.at - b.at);
  const known = byTime.filter(
    ({ row }) =>
      station(row.from, stationCode(route.from), route.from) && station(row.to, stationCode(route.to), route.to),
  );
  // A train from a station we cannot name must not be left out in silence when they want the first or the last one.
  const ends3 = /\b(first|earliest)\b/i.test(goal)
    ? byTime.slice(0, 1)
    : /\b(next|now)\b/i.test(goal)
      ? byTime.slice(0, 2)
      : /\blast\b/i.test(goal)
        ? byTime.slice(-1)
        : null;
  const chosen =
    ends3 ??
    known
      .toSorted((a, b) => a.row.minutes - b.row.minutes)
      .slice(0, 2)
      .toSorted((a, b) => a.at - b.at);
  if (!chosen.length || chosen.some((one) => !known.includes(one))) return null;
  const nameOf = (date: number) => WEEK[(local.getUTCDay() + date) % 7]!;
  const each = chosen.map(({ row, date }) => {
    const nights = Math.floor((minuteOf(row.departs) + row.minutes) / DAY);
    return `${spokenName(row.name)}, number ${row.number}, leaves ${station(row.from, stationCode(route.from), route.from)} at ${row.departs}${date > ahead ? ` after midnight, so on ${nameOf(date)},` : ""} and reaches ${station(row.to, stationCode(route.to), route.to)} at ${row.arrives}${nights === 1 ? " the next day" : nights > 1 ? ` on ${nameOf(date + nights)}` : ""}`;
  });
  return {
    answer: `${ahead === 0 ? "Today" : ahead === 1 ? "Tomorrow" : `On ${nameOf(ahead)}`}${when ? ` ${when}` : ""}, from ${route.from} to ${route.to}: ${each.join(". ")}.${!ends3 && found.length > chosen.length ? " There are other trains too." : ""}`,
    quotes: [heading, ...chosen.map(({ row }) => row.row)],
    why: `Today is ${nameOf(0)}, and it is ${String(local.getUTCHours()).padStart(2, "0")}:${String(local.getUTCMinutes()).padStart(2, "0")} now.${when ? ` Trains ${when} leave between ${clock(starts)} and ${clock(ends)}.` : ""} ${ends3 ? "The list was sorted by departure, and this is the first, the next or the last that they asked for." : "There are more trains in that time, and the two fastest were chosen."} Whether they run on that day was checked in the columns. ${[...new Set(chosen.flatMap(({ row }) => [`${row.from} is ${station(row.from, stationCode(route.from), route.from)}`, `${row.to} is ${station(row.to, stationCode(route.to), route.to)}`]))].join(", ")}.`,
  };
}

export const BETWEEN_READING =
  "Each row is one train: number, name, station where it leaves, departure, station where it arrives, arrival, duration, and then Y or X for Sunday, Monday, Tuesday, Wednesday, Thursday, Friday and Saturday. Y means that it runs on that day. A train's name often holds station codes, such as VSKP for Visakhapatnam.";

export function betweenPage(route: Route): StartPage | null {
  const [from, to] = [stationCode(route.from), stationCode(route.to)];
  if (!from || !to || from === to) return null;
  const slug = (city: string) => city.trim().replace(/[^A-Za-z]+/g, "-");
  return {
    url: `https://etrain.info/trains/${slug(route.from)}-${from}-to-${slug(route.to)}-${to}`,
    note: `This page lists every train from ${route.from} to ${route.to}. ${BETWEEN_READING} Name at most two trains that fit the day and the time they asked about, each with its number, departure and arrival, and quote their rows and the heading.`,
  };
}
