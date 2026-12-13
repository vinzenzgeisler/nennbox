/**
 * Pad the entire lookup/enqueue path for known, unknown and deduped addresses.
 * A monotonic clock prevents wall-clock corrections from undoing the floor.
 * Slow work is still awaited, never cut off or continued after the response.
 * This masks normal DB variance, not arbitrary database stalls over the floor.
 */
export async function withParticipantRequestTiming(work: () => Promise<void>) {
  const started = performance.now();
  try {
    await work();
  } finally {
    const remaining = 500 - (performance.now() - started);
    if (remaining > 0)
      await new Promise<void>((resolve) => setTimeout(resolve, remaining));
  }
}
