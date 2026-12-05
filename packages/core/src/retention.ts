import type { RequestContext } from './context.js';

export function assertParticipantRetentionMonths(months: number): number {
  if (!Number.isInteger(months) || months < 3 || months > 36)
    throw new Error('Participant retention must be 3–36 months');
  return months;
}

/** Calendar arithmetic, clamped to the last day of the destination month. */
export function planEventRetention(endsOn: string, participantMonths = 12) {
  assertParticipantRetentionMonths(participantMonths);
  const end = new Date(endsOn + 'T00:00:00.000Z');
  if (!Number.isFinite(end.getTime()))
    throw new Error('Invalid event end date');
  const health = new Date(end);
  health.setUTCDate(health.getUTCDate() + 14);
  const participant = new Date(
    Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + participantMonths, 1),
  );
  const last = new Date(
    Date.UTC(participant.getUTCFullYear(), participant.getUTCMonth() + 1, 0),
  ).getUTCDate();
  participant.setUTCDate(Math.min(end.getUTCDate(), last));
  return {
    participantMonths,
    healthDeleteOn: health.toISOString().slice(0, 10),
    participantDeleteOn: participant.toISOString().slice(0, 10),
    accountingRetained: true as const,
  };
}

export interface EventRetentionPreview {
  participantMonths: number;
  healthDeleteOn: string;
  participantDeleteOn: string;
  erasedAt: string | null;
  healthErasedAt: string | null;
  accountingRetained: true;
  accountingRetentionYears: 10;
  correspondenceRetentionYears: 6;
  counts: {
    entries: number;
    groups: number;
    documents: number;
    healthGroups: number;
  };
}

export interface EventRetentionRepository {
  preview(
    ctx: RequestContext,
    eventId: string,
  ): Promise<EventRetentionPreview | null>;
  configure(ctx: RequestContext, months: number): Promise<void>;
}
