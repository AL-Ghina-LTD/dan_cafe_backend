const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 60 * 60 * 1000;

export function computeNextAttemptAt(attemptCount: number, now: Date): Date {
  const exponent = Math.max(0, attemptCount);
  const delay = Math.min(BASE_DELAY_MS * 2 ** exponent, MAX_DELAY_MS);
  return new Date(now.getTime() + delay);
}
