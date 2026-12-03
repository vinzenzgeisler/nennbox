/** Shared bounded backoff for tenant and deployment mail. */
export function mailRetryAt(now: Date, attempts: number): Date {
  return new Date(
    now.getTime() + Math.min(60 * 60_000, 30_000 * 2 ** (attempts - 1)),
  );
}
