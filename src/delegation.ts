import { departureReminder } from "./operator/journey.ts";
import type { Task, TaskResult } from "./operator/navigator.ts";
import { isProduct, soldAtMandi } from "./operator/prices.ts";
import type { Tool } from "./sarvam/chat.ts";
import type { Condition, Keeper, Owner } from "./watch.ts";
import { clock, inIndia } from "./when.ts";

const text = (description: string) => ({ type: "string", description });
const object = (properties: Record<string, unknown>, optional: string[] = []) => ({
  type: "object",
  properties,
  required: Object.keys(properties).filter((k) => !optional.includes(k)),
  additionalProperties: false,
});
const task = (name: string, description: string, fields: Record<string, unknown>): Tool => ({
  type: "function",
  function: { name, description, parameters: object(fields) },
});

export const comparisonTool = task(
  "compare_markets",
  "Compare net proceeds from selling one crop at two to four different named mandis. Ask for missing costs and locations first. Never assume a zero charge.",
  {
    item: text("Crop name in English"),
    quantityKg: { type: "number", description: "Weight offered in kilograms" },
    grade: text("Variety or grade given by the caller, or empty"),
    markets: {
      type: "array",
      minItems: 2,
      maxItems: 4,
      items: object(
        {
          name: text("Mandi town in English letters"),
          district: text("District in English letters"),
          state: text("State in English letters"),
          transport: {
            type: "number",
            description: "Total transport and handling costs in rupees for this trip as given by the caller",
          },
          commissionPct: {
            type: "number",
            description: "Commission percentage given by the caller. Use zero only if they confirmed no commission.",
          },
          spoilagePct: {
            type: "number",
            minimum: 0,
            maximum: 100,
            description:
              "Optional percent of this load that cannot sell, only if explicitly provided by the caller. Never infer it from a forecast.",
          },
        },
        ["spoilagePct"],
      ),
    },
  },
);

export const reviseMarketsTool = task(
  "revise_markets",
  "Recalculate the latest market comparison with caller corrections only. Other costs and locations stay unchanged. Ask if a cost or location is unclear.",
  {
    quantityKg: { type: "number", description: "New total kilograms or -1 to keep the previous quantity" },
    changes: {
      type: "array",
      maxItems: 12,
      items: object({
        market: text("Exact name of an existing market"),
        field: { type: "string", enum: ["transport", "commissionPct", "spoilagePct"] },
        amount: {
          type: "number",
          description:
            "New total trip cost in rupees or commission or spoilage percent. Only use explicit values, including zero. Never estimate from weather.",
        },
      }),
    },
  },
);

export const pickupTool = task(
  "compare_pickup",
  "Compare a buyer collecting the entire same-grade load with the last verified mandi comparison. Ask the price per kg and total deductions if missing. Never infer deductions, including zero. Readback is required.",
  {
    perKg: { type: "number", description: "Buyer's explicit rupees per kilogram" },
    deductions: {
      type: "number",
      description:
        "Total rupees withheld from the entire payment including any other seller costs. Zero only when explicit.",
    },
  },
);

export const advantageTool = task(
  "advantage_alert",
  "Request a single callback on the stated day before a cutoff if a specific mandi's net estimate beats a confirmed pickup or another named mandi by AT LEAST a whole-load rupee amount. Ask for day, time, both options and required difference. Never use for per-unit prices.",
  {
    target: text("Name of the destination market in the last comparison"),
    baseline: text("The word pickup for a confirmed buyer offer, otherwise the exact other market name"),
    date: text("Specific monitoring date YYYY-MM-DD in India"),
    before: text("Exclusive cutoff HH:MM in 24 hour India time"),
    eitherWay: {
      type: "boolean",
      description:
        "True only when the caller explicitly requests an update even if the target is missed. Final check is 15 minutes before the cutoff. Otherwise false.",
    },
    minimum: { type: "number", description: "Minimum advantage in rupees across the whole load" },
  },
);

export const netAlertTool = task(
  "net_alert",
  "Ask permission to ring once when the BEST WHOLE LOAD proceeds after transport and commission at the last compared markets exceed a total number of rupees. Never use for unit prices or a specific market. The previous quantity and charges will be read back.",
  { above: { type: "number", description: "The strict lower bound in total rupees given by the caller" } },
);

export const journeyTool = task(
  "train_alert",
  "Schedule one alert for a train. Ask for missing details. Use this for scheduled departure reminders and for delays instead of generic alerts.",
  {
    kind: { type: "string", enum: ["departure", "delay"] },
    train: text("Five digit train number. A train name also works for departure reminders."),
    from: text("Boarding station for departure. Empty for delay."),
    to: text("Destination if stated, else empty"),
    date: text("YYYY-MM-DD in India. For departure use the date of boarding. Delay requires the train's origin date."),
    minutes: { type: "integer", description: "Minutes before departure, or notify if delay exceeds this many minutes" },
  },
);

export const followUpTool = task(
  "follow_up",
  "Act on the current delivered callback only. Complete only if they explicitly say it is done. Snooze a one-time reminder only if they request another time.",
  {
    action: { type: "string", enum: ["complete", "snooze"] },
    minutes: { type: "integer", description: "Minutes until the next reminder (5 to 1440), zero when complete" },
  },
);

// A planner can turn "rain the next day" into "rain the next day and
// the day after". Keep the same horizon in the condition and its lookup.
const nextRainDay =
  /\b(?:next day|tomorrow)\b|अगले दिन|మరుసటి రోజు|రేపు|அடுத்த நாள்|ಮರುದಿನ|പിറ്റേന്ന്|दुसऱ्या दिवशी|બીજા દિવસે|পরের দিন|ਅਗਲੇ ਦਿਨ|ପରଦିନ/iu;
const severalDays =
  /\b(?:and|or|through|until|day after|days|today|week)\b|और|परसों|మరియు|ఎల్లుండి|மறுநாள்|மற்றும்|ಮತ್ತು|ನಾಡಿದ್ದು|മറ്റന്നാൾ|കൂടാതെ|आणि|परवा|અને|અથવા|પરમ|ત્રીજા|દિવસો|এবং|পরশু|ਅਤੇ|ਪਰਸੋਂ|ଏବଂ|ଦୁଇ|[0-9०-९૦-૯౦-౯]/iu;

export function scopeRainAlert(words: string, args: Record<string, unknown>): Record<string, unknown> {
  const { about, goal } = args;
  if (args.test !== "happens" || typeof about !== "string" || typeof goal !== "string") return args;
  const said = words
    .normalize("NFC")
    .replace(/[\u200c\u200d]/gu, "")
    .replace(/\s+/gu, " ");
  if (
    !nextRainDay.test(said) ||
    severalDays.test(said) ||
    !/\brain(?:y|fall|s|ing)?\b/i.test(about + " " + goal) ||
    !/\brain(?:y|fall|s|ing)?\b|बारिश|వర్షం|மழை|ಮಳೆ|മഴ|पाऊस|વરસાદ|বৃষ্টি|ਮੀਂਹ|ବର୍ଷା/iu.test(said)
  )
    return args;
  const narrow = (s: string) =>
    s.replace(
      /\b((?:the )?next day|tomorrow)\s+(?:and|or)\s+(?:the )?(?:day after(?: tomorrow| that)?|following day)\b/gi,
      "$1",
    );
  const summary = narrow(about);
  const lookup = narrow(goal);
  // Don't read back a proposed line containing the extra day.
  return summary === about && lookup === goal ? args : { ...args, about: summary, goal: lookup, say: "" };
}

/** A malformed threshold must never fall back to a general-language decision. */
export function alertCondition(args: Record<string, unknown>, about: string, goal: string): Condition | null {
  const { test, number, per } = args;
  // No generic extraction or free-text condition can establish proceeds after costs.
  if (
    /\b(?:pickup|farm[ -]?gate|beats?|better than|(?:earn|pay)s? more|(?:more|less) than (?:the )?(?:trader|buyer|local))\b/i.test(
      about + " " + goal,
    )
  )
    return null;
  if (
    /\b(?:net (?:amount|return|income|earnings|proceeds|profit)|proceeds|after (?:commission|transport|freight|costs))\b/i.test(
      about + " " + goal,
    )
  )
    return null;
  const crop = typeof args.item === "string" && soldAtMandi(args.item);
  const location = typeof args.search === "string" && !!args.search.trim();
  const weight = per === "kg" || per === "quintal" || per === "tonne";
  // A phone or earbuds have one price for all of India, and no weight.
  const item = String(args.item ?? "").trim();
  const search = String(args.search ?? "").toLowerCase();
  const anywhere =
    !location ||
    /^\s*(?:all )?india\s*$/.test(search) ||
    (!!item && search.includes(item.toLowerCase().split(" ")[0]!));
  const product = per === "other" && anywhere && isProduct(args.site_id, item);
  // An amount is compared in code, and never by a model that reads "drops to 2,000 rupees".
  if (
    product &&
    test === "happens" &&
    /\b(?:price|costs?|rupees|rs|drops?|falls?|lower|cheaper|discount|sale)\b|₹/i.test(about) &&
    /\d/.test(
      item
        .toLowerCase()
        .split(/\s+/)
        .reduce((rest, word) => rest.replace(word, " "), about.toLowerCase()),
    )
  )
    return null;
  const price = product ? false : crop || weight || /\b(?:mandi|per kg|quintal|tonne)\b/i.test(about + " " + goal);
  if (test === "happens") {
    if (
      number !== 0 ||
      (price && /\d|\b(?:exceeds?|above|below|under|over)\b/i.test(about)) ||
      /\b(?:exceeds?|above|below|under|over|more than|less than)\b.{0,20}\d/i.test(about)
    )
      return null;
    return { test, what: about };
  }
  if (test !== "above" && test !== "below") return null;
  if (typeof number !== "number" || !Number.isFinite(number) || number <= 0 || number > 1_000_000_000) return null;
  if (price && (!crop || !location || !weight || Math.abs(number * 100 - Math.round(number * 100)) > 1e-5)) return null;
  if (!weight && per !== "other") return null;
  return { test, number, per };
}

export interface TrainPlan {
  kind: "departure" | "delay";
  task: Task & { train: NonNullable<Task["train"]> };
  date: string;
  minutes: number;
}

export function trainPlan(args: Record<string, unknown>, now = Date.now()): TrainPlan | null {
  const { kind, date, minutes } = args;
  const train = String(args.train ?? "").trim();
  const from = String(args.from ?? "").trim();
  const to = String(args.to ?? "").trim();
  if (
    typeof minutes !== "number" ||
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > 1440 ||
    typeof date !== "string"
  )
    return null;
  const day = inIndia(date, "00:00");
  if (!day || !train || ![train, from, to].every((v) => /^[A-Za-z0-9 .()'-]{0,70}$/.test(v))) return null;
  if (kind === "departure" && from && day + 86_400_000 > now && day < now + 365 * 86_400_000) {
    const goal =
      "When does train " +
      train +
      " leave " +
      from +
      (to ? " towards " + to : "") +
      "? Give its scheduled departure and running days. Quote the service number, boarding station, departure and day of run.";
    return { kind, date, minutes, task: { goal, siteId: "etrain", train: { train, from, to } } };
  }
  if (kind === "delay" && /^\d{5}$/.test(train) && day <= now + 7 * 86_400_000 && day + 4 * 86_400_000 > now) {
    const goal =
      "Live running status of train " +
      train +
      ", start date " +
      date +
      ". Quote the train number, origin start date in full and latest explicit delay in minutes or HH:MM.";
    return { kind, date, minutes, task: { goal, siteId: "trains", search: train, train: { train, from: "", to: "" } } };
  }
  return null;
}

export function scheduleJourney(
  plan: TrainPlan,
  owner: Owner,
  language: string,
  keeper: Keeper,
  result?: TaskResult,
  now = Date.now(),
) {
  const { kind, date, minutes, task } = plan;
  if (kind === "delay") {
    const day = inIndia(date, "00:00")!;
    const deadline = day + 4 * 86_400_000;
    const about = "train " + task.train.train + " starting " + date + " is more than " + minutes + " minutes late";
    const watch = keeper.add({
      owner,
      language,
      kind: "condition",
      about,
      task,
      delay: { originDate: date, minutes },
      everyMs: 15 * 60_000,
      nextAt: Math.max(now + 8_000, day),
      deadline,
      endsAt: deadline,
    });
    return watch ? "I will check whether " + about + ". I will stop after four days from the start date." : null;
  }
  if (result?.status !== "done") return null;
  const verified = departureReminder(task.train, result, date, minutes, now);
  if (!verified) return null;
  const { at, departureAt, station, trainNumber } = verified;
  const about =
    "Train " +
    trainNumber +
    " is scheduled to leave " +
    station +
    " on " +
    clock(departureAt) +
    " India time. Check live status before you leave.";
  const watch = keeper.add({
    owner,
    language,
    kind: "reminder",
    about,
    nextAt: at,
    endsAt: departureAt,
    deadline: departureAt,
    proof: {
      answer: result.answer,
      quotes: result.quotes,
      url: result.url,
      site: result.site,
      support: result.support,
      official: result.official,
      checkedAt: now,
    },
  });
  return watch ? "I will remind you on " + clock(at) + " India time. " + about : null;
}
