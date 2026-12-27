// One rule for waiting times. The report page and scripts/make-report.ts both use it.
// evals/calls.ts records the last operator text event. A lookup that ran out of time may
// have an interim response, so those rows keep their grade but give no waiting time.
export const timedOut = (call) => call.result === "none" && /\b100\s+seconds\b|timed out/i.test(call.why ?? "");
export const timed = (call) =>
  !timedOut(call) && !!call.spoken?.trim() && Number.isFinite(call.seconds) && call.seconds > 0;
/** Median and 95th percentile (nearest rank), in seconds. */
export function timing(calls) {
  const times = calls
    .filter(timed)
    .map((call) => call.seconds)
    .sort((a, b) => a - b);
  const n = times.length;
  if (!n) return { n };
  const median = (times[Math.floor((n - 1) / 2)] + times[Math.floor(n / 2)]) / 2;
  return { n, p50: median, p95: times[Math.ceil(0.95 * n) - 1] };
}
