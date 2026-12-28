export const tasks: string[];
export function createStudy(): {
  protocol: string;
  id: string;
  people: {
    id: string;
    withdrawn: boolean;
    trials: { task: string; id: string; observation: Record<string, unknown> | null }[];
  }[];
};
export function validateStudy(input: unknown): ReturnType<typeof createStudy>;
export function sponsorEstimate(
  study: unknown,
  tasksWanted: number,
  budgetPaise: number,
): { projectedPaise: number; remainingPaise: number } | null;
type Timing = { timed: number; medianSeconds: number | null; p95Seconds: number | null };
type Charges = { attempts: number; itemised: number; completed: number; perCompletionPaise: number | null };
export function impactEvidence(rows: Record<string, unknown>[]): {
  all: Charges;
  callbacks: Charges | null;
  verifiedIndependent: number;
  verifiedAssisted: number;
  firstAudio: Timing;
  usefulReply: Timing;
};
export function reviewStudy(input: unknown): {
  impact: ReturnType<typeof impactEvidence>;
  assessment: string;
  recorded: number;
  planned: number;
  participants: number;
  allThree: number;
  withdrawn: number;
  goals: Record<
    "handsetReceipts" | "independent" | "understood" | "usefulReply" | "calculationErrors",
    { status: string; count?: number; medianSeconds?: number | null; checked?: number; errors?: number }
  >;
};
