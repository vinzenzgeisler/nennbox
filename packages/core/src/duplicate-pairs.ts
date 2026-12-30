import type { RequestContext } from './context.js';

/** A decision concerns exactly one unordered pair, not a person globally. */
export function duplicatePairKey(left: string, right: string): string {
  return [left.toLowerCase(), right.toLowerCase()].sort().join(':');
}
export interface DuplicatePairRepository {
  dismiss(
    ctx: RequestContext,
    eventId: string,
    left: string,
    right: string,
    actor: string,
  ): Promise<boolean>;
  messageCounts(
    ctx: RequestContext,
    eventId: string,
    ids: readonly string[],
  ): Promise<Record<string, number>>;
}
