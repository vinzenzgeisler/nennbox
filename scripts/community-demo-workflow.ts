import type { EntryWorkflowRepository, RequestContext } from '@nennbox/core';
import { demoWorkflow } from './community-demo-data.js';

/** Demo upgrades obey the same revision and migration guards as the designer. */
export async function activateDemoWorkflow(
  repository: EntryWorkflowRepository,
  ctx: RequestContext,
  eventId: string,
  reason: string,
) {
  const current = await repository.getEffective(ctx, eventId);
  if (!current || !repository.previewEvent)
    throw new Error('Demo workflow preview unavailable');
  const plan = await repository.previewEvent(
    ctx,
    eventId,
    demoWorkflow,
    current.id,
    {},
  );
  if (!plan || plan.errors.length)
    throw new Error(
      'Demo workflow migration conflicts: ' + plan?.errors.join(', '),
    );
  return repository.setEvent(ctx, eventId, demoWorkflow, 'demo-seed', reason, {
    expectedRevisionId: current.id,
    migration: {
      statusMapping: {},
      expectedAffectedEntries: plan.affectedEntries,
      expectedFingerprint: plan.fingerprint,
    },
  });
}
