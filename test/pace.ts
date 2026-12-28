import type { Pace } from "../src/turn-taking.ts";

/** For tests that say one whole sentence after another without a pause. */
export const WHOLE: Pace = {
  merge: 0,
  hold: 0,
  decide: 0,
  unheard: 0,
  cue: 300,
  laterCue: 1000,
  together: 400,
  both: 0,
};
