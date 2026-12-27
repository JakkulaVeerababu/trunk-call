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
export function reviewStudy(input: unknown): {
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
