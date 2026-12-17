/** Fixed-cardinality, process-local security metrics. No attacker-controlled labels or PII.
 * Emit at most one aggregate per minute (per worker), never a row per anonymous attempt.
 * Counters reset on process restart; deployment logging supplies retention/aggregation.
 */
export function createPasskeyRejectionAudit(
  emit: (counts: Readonly<Record<'rejected' | 'limited', number>>) => void = (
    counts,
  ) => console.info('Passkey rejection aggregate', counts),
  now: () => number = Date.now,
) {
  let nextEmission = 0;
  let counts = { rejected: 0, limited: 0 };
  return (outcome: 'rejected' | 'limited') => {
    counts[outcome] = Math.min(Number.MAX_SAFE_INTEGER, counts[outcome] + 1);
    const time = now();
    if (time < nextEmission) return;
    emit({ ...counts });
    counts = { rejected: 0, limited: 0 };
    nextEmission = time + 60_000;
  };
}
