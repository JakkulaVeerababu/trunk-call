type Timed = { result: string; why?: string; spoken?: string; seconds: number };
export function timedOut(call: Timed): boolean;
export function timed(call: Timed): boolean;
export function timing(calls: Timed[]): { n: number; p50?: number; p95?: number };
