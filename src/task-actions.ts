import { languageById } from "./config.ts";
import type { Letter } from "./letter.ts";
import type { Keeper, Owner } from "./watch.ts";
import { clock } from "./when.ts";

export interface LineAction {
  type?: string;
  device?: unknown;
  id?: unknown;
  minutes?: unknown;
  at?: unknown;
  language?: unknown;
  routine?: unknown;
  sample?: unknown;
  time?: unknown;
  consent?: unknown;
}

export type Upload = Letter & { device: string; scheduled?: string };
const status = (ok: boolean, message: string) => ({ type: "task_status", ok, message });
const day = 86_400_000;

/** Resolve a browser command against the established owner, never a supplied user ID. */
export function taskAction(
  keeper: Keeper,
  owner: Owner,
  cmd: LineAction,
  letters: Map<string, Upload>,
  now = Date.now(),
) {
  const id = typeof cmd.id === "string" ? cmd.id : "";
  const language = languageById(typeof cmd.language === "string" ? cmd.language : "en").id;
  const failed = status(false, "That task is no longer available or the requested change is outside its time window.");
  if (owner.kind !== "browser") return failed;
  switch (cmd.type) {
    case "daily_routine": {
      const labels = ["Review today's market prices", "Check tomorrow's forecast", "Review my travel plans"] as const;
      const label = typeof cmd.routine === "number" && Number.isInteger(cmd.routine) ? labels[cmd.routine] : undefined;
      if (
        !label ||
        typeof cmd.time !== "string" ||
        !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(cmd.time) ||
        cmd.consent !== true
      )
        return failed;
      const added = keeper.add({ owner, language, kind: "daily", routine: true, time: cmd.time, about: label });
      return added
        ? status(true, "Browser reminder set for " + cmd.time + " IST for up to seven days. Keep this tab open.")
        : status(false, "That reminder already exists or the task list is full.");
    }
    case "pause":
      return keeper.pause(id, owner) ? status(true, "Paused for up to 24 hours.") : failed;
    case "resume":
      return keeper.pause(id, owner, true) ? status(true, "Monitoring resumed.") : failed;
    case "demo_reminder": {
      const at = now + 60_000;
      const train = cmd.sample === "train";
      const added = keeper.add({
        owner,
        language: train ? "te" : language,
        about: train ? "Godavari Express · saved Telugu answer" : "One-minute browser callback",
        kind: "reminder",
        demo: true,
        ...(train ? { sample: "train" } : {}),
        nextAt: at,
        endsAt: at + 10 * 60_000,
      });
      return added
        ? status(true, "Scheduled for one minute from now. Stay on this page and end any active call.")
        : status(false, "A test is already waiting or your task list is full.");
    }
    case "answer_demo": {
      const test = keeper.of(owner).find((w) => w.id === id && (w.demo || w.routine));
      if (test?.routine && keeper.pickUp(test.id, owner))
        return status(true, test.about + ". Your reminder was delivered.");
      if (!test || !keeper.pickUp(test.id, owner)) return failed;
      if (test.sample === "train")
        return {
          ...status(true, "Sample • Godavari Express leaves Visakhapatnam at 5:20 PM. Recheck before travelling."),
          sample: "train",
        };
      return status(true, "Your scheduled browser callback arrived. Have you done it? Choose Mark done or Snooze.");
    }
    case "letter_reminder": {
      const letter = letters.get(id);
      const at = cmd.at;
      if (!letter || letter.device !== owner.id || !letter.deadline)
        return status(false, "Reopen the document and check the deadline first.");
      // A cancelled reminder may be set again.
      if (letter.scheduled && keeper.of(owner).some((watch) => watch.id === letter.scheduled))
        return status(false, "A reminder for this upload was already created.");
      if (
        typeof at !== "number" ||
        !Number.isSafeInteger(at) ||
        at <= now ||
        at >= letter.deadline ||
        at > now + 370 * day
      )
        return status(false, "Choose a future time before the document deadline.");
      // Only a neutral description and times are persisted. Never retain the letter in a watch.
      const saved = keeper.add({
        owner,
        language,
        kind: "reminder",
        about: "Review your letter and finish its required steps",
        nextAt: at,
        deadline: letter.deadline,
        endsAt: letter.deadline,
      });
      if (!saved) return status(false, "No more reminders can be added right now.");
      letter.scheduled = saved.id;
      return status(true, "Reminder scheduled for " + clock(at) + " IST.");
    }
    case "cancel":
      return keeper.cancel(id, owner) ? status(true, "Callback cancelled.") : failed;
    case "complete":
      return keeper.complete(id, owner) ? status(true, "Task marked complete.") : failed;
    case "forget":
      return keeper.forget(id, owner) ? status(true, "Removed from your history.") : failed;
    case "snooze":
      return typeof cmd.minutes === "number" && keeper.snooze(id, owner, cmd.minutes)
        ? status(true, "Reminder rescheduled in " + cmd.minutes + " minutes.")
        : failed;
    default:
      return failed;
  }
}
