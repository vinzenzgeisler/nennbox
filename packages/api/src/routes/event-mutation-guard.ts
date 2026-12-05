import {
  ArchivedEventError,
  assertEventMutationWritable,
  type EventMutationTarget,
} from '@nennbox/core';
import type { ApiDeps } from '../types.js';
import type { MemberGuardResult } from './guard.js';

/** Read-only POST projections and explicit lifecycle deletion are not operational edits. */
export function eventMutationTarget(
  request: Request,
): EventMutationTarget | null {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return null;
  const path = new URL(request.url).pathname;
  if (request.method === 'DELETE' && /^\/admin\/events\/[^/]+$/.test(path))
    return null;
  if (/\/(entries\.csv|print-documents|preview)$/.test(path)) return null;
  // Accounting (invoice payments, refunds, corrections) continues on archived
  // events: /admin/invoices/* and /admin/payments/* are deliberately not guarded.
  const match =
    /^\/admin\/(events|entries|entry-changes|message-campaigns)\/([^/]+)/.exec(
      path,
    );
  if (!match) return null;
  const kinds = {
    events: 'event',
    entries: 'entry',
    'entry-changes': 'change',
    'message-campaigns': 'campaign',
  } as const;
  // Collection actions (setup/provider) have no existing event to mutate.
  if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(match[2]!)) return null;
  return { kind: kinds[match[1] as keyof typeof kinds], id: match[2]! };
}

/** Runs only after the route's actual role/permission check, before any effects. */
export function guardEventMutations(
  requireMember: (
    request: Request,
    permission?: string,
  ) => Promise<MemberGuardResult>,
  deps: ApiDeps,
) {
  return async (
    request: Request,
    permission?: string,
  ): Promise<MemberGuardResult> => {
    const result = await requireMember(request, permission);
    if (!result.ok) return result;
    const target = eventMutationTarget(request);
    if (!target) return result;
    try {
      await assertEventMutationWritable(result.context, target, deps.events);
      return result;
    } catch (error) {
      if (error instanceof ArchivedEventError)
        return { ok: false, status: 409, error: 'Archived event is read-only' };
      throw error;
    }
  };
}
