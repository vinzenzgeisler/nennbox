import type { EventOverview } from '@nennbox/contracts';
import type { RequestContext } from './context.js';

export type { EventOverview, OverviewWarning } from '@nennbox/contracts';

export type OverviewRepositoryResult =
  | { readonly ok: true; readonly overview: EventOverview }
  | { readonly ok: false; readonly error: 'event-not-found' };

export interface OverviewRepository {
  getEventOverview(
    ctx: RequestContext,
    eventId: string,
    now: Date,
  ): Promise<OverviewRepositoryResult>;
}

export type OverviewResult = OverviewRepositoryResult;

export async function getEventOverview(
  ctx: RequestContext,
  repository: OverviewRepository,
  eventId: string,
  now: Date = new Date(),
): Promise<OverviewResult> {
  return repository.getEventOverview(ctx, eventId, now);
}
