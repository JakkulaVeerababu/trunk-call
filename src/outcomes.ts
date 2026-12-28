import { readFile } from "node:fs/promises";
import { impactEvidence } from "../public/field.study.js";
import { isoDay } from "./when.ts";

// Human observations only. No caller identifier, free text or synthetic attempt
// can be imported. Each new release replaces the complete reviewed cohort.
const fields = {
  channel: ["Handset", "Live web"],
  language: [
    "Telugu",
    "Hindi",
    "English",
    "Tamil",
    "Kannada",
    "Malayalam",
    "Marathi",
    "Bengali",
    "Punjabi",
    "Gujarati",
    "Odia",
    "Mixed",
  ],
  task: ["Market comparison", "Price alert", "Train lookup", "Weather", "Reminder", "Document", "Other task"],
  result: ["Independent", "With help", "Unanswered", "Incorrect", "Disconnected"],
  ring: ["Not requested", "Scheduled only", "Rang, no answer", "Answered", "Acknowledged", "Failed"],
  checked: ["Not checked", "Matches", "Conflict", "Not applicable"],
};
const invalid = (): never => {
  throw Error("Invalid field cohort");
};
const duration = (n: unknown) =>
  typeof n === "string" && (n === "" || (/^(0|[1-9]\d{0,4})(\.\d)?$/.test(n) && Number(n) <= 86400));
const medianSeconds = (values: number[]) => {
  values.sort((a, b) => a - b);
  return values.length < 5
    ? null
    : Math.round(5 * (values[Math.floor((values.length - 1) / 2)]! + values[Math.floor(values.length / 2)]!)) / 10;
};
export function observed(input: unknown) {
  if (!Array.isArray(input) || input.length > 10000) return invalid();
  const waits: number[] = [];
  let independent = 0,
    helped = 0,
    requested = 0,
    answered = 0,
    acknowledged = 0,
    conflicts = 0,
    matched = 0;
  const audible: number[] = [];
  let extended = 0,
    confirmed = 0,
    asked = 0,
    dropoffs = 0,
    beforeAudio = 0,
    billed = 0,
    costPaise = 0;
  for (const row of input) {
    if (
      !row ||
      typeof row !== "object" ||
      Array.isArray(row) ||
      row.publicConsent !== true ||
      !Object.entries(fields).every(([key, allowed]) => allowed.includes(row[key])) ||
      !duration(row.seconds)
    )
      return invalid();
    const success = row.result === "Independent" || row.result === "With help";
    if (row.checked === "Conflict" && success) return invalid();
    if (Object.keys(row).length !== 8) {
      if (
        Object.keys(row).length !== 12 ||
        !duration(row.audibleSeconds) ||
        !["Not checked", "Confirmed", "Not confirmed"].includes(row.confirmation) ||
        !["Not recorded", "Before audio", "During reply", "Before callback", "During callback"].includes(
          row.dropStage,
        ) ||
        (row.receiptPaise !== null &&
          (!Number.isSafeInteger(row.receiptPaise) || row.receiptPaise < 0 || row.receiptPaise > 1_000_000)) ||
        (row.confirmation === "Confirmed" && !success) ||
        (row.confirmation === "Not confirmed" && success) ||
        (row.seconds !== "" && !success && row.result !== "Incorrect") ||
        (row.dropStage !== "Not recorded" && row.result !== "Disconnected") ||
        (row.dropStage === "Before audio" && row.audibleSeconds !== "") ||
        (row.dropStage === "Before callback" && ["Not requested", "Answered", "Acknowledged"].includes(row.ring)) ||
        (row.dropStage === "During callback" && !["Answered", "Acknowledged"].includes(row.ring)) ||
        (row.audibleSeconds !== "" && row.seconds !== "" && Number(row.audibleSeconds) > Number(row.seconds))
      )
        return invalid();
      extended++;
      if (row.audibleSeconds !== "") audible.push(Number(row.audibleSeconds));
      if (row.confirmation !== "Not checked") asked++;
      if (row.confirmation === "Confirmed") confirmed++;
      if (row.result === "Disconnected") dropoffs++;
      if (row.dropStage === "Before audio") beforeAudio++;
      if (row.receiptPaise !== null) {
        billed++;
        costPaise += row.receiptPaise;
      }
    }
    if (row.result === "Independent") independent++;
    if (row.result === "With help") helped++;
    if (row.ring !== "Not requested") requested++;
    if (row.ring === "Answered" || row.ring === "Acknowledged") answered++;
    if (row.ring === "Acknowledged") acknowledged++;
    if (row.checked === "Conflict") conflicts++;
    if (row.checked === "Matches") matched++;
    if (row.seconds !== "" && (success || row.result === "Incorrect")) waits.push(Number(row.seconds));
  }
  // Do not release tiny cohorts or any potentially identifying breakdowns.
  if (input.length < 5) return { published: false as const };
  return {
    published: true as const,
    attempts: input.length,
    independent,
    helped,
    requested,
    answered,
    acknowledged,
    conflicts,
    matched,
    timed: waits.length,
    median: medianSeconds(waits),
    ...(extended >= 5
      ? {
          ...(asked >= 5 ? { impact: impactEvidence(input) } : {}),
          observations: {
            attempts: extended,
            heard: audible.length,
            medianAudible: medianSeconds(audible),
            confirmed: asked >= 5 ? confirmed : null,
            asked,
            dropoffs,
            beforeAudio,
            billed,
            meanReceiptPaise: billed >= 5 ? Math.round(costPaise / billed) : null,
          },
        }
      : {}),
  };
}

export async function fieldOutcomes(file = new URL("../data/field-cohort.json", import.meta.url)) {
  try {
    const text = await readFile(file, "utf8");
    if (text.length > 4_000_000) return invalid();
    const data = JSON.parse(text);
    if (
      !data ||
      typeof data.reviewed !== "string" ||
      !/^20\d\d-\d\d-\d\d$/.test(data.reviewed) ||
      !Number.isFinite(Date.parse(data.reviewed)) ||
      new Date(data.reviewed).toISOString().slice(0, 10) !== data.reviewed ||
      data.reviewed > isoDay()
    )
      return invalid();
    const summary = observed(data.rows);
    return summary.published ? { ...summary, reviewed: data.reviewed } : summary;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { published: false as const };
    throw Error("Field results unavailable");
  }
}
