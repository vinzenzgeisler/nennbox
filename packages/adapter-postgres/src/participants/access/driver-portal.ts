import type { CanonicalOrigin } from '@nennbox/core';
import { createParticipantEmailChange } from './participant-email-change.js';
import type { Database } from '../../database.js';
import { createDriverPortalPayment } from './driver-portal-payment.js';
import { createDriverPortalAccess } from './driver-portal-access.js';
import { createDriverPortalView } from './driver-portal-view.js';
import { createDriverPortalMutations } from './driver-portal-mutations.js';
import { createDriverPortalChanges } from './driver-portal-changes.js';
import { createDriverPortalHealth } from './driver-portal-health.js';
import { createParticipantAccess } from './participant-access.js';
export function createDriverPortalRepository(
  db: Database,
  canonicalOrigin: CanonicalOrigin,
) {
  const access = createDriverPortalAccess(db, canonicalOrigin);
  return {
    ...access,
    ...createParticipantEmailChange(db),
    ...createParticipantAccess(db, canonicalOrigin),
    ...createDriverPortalView(db, access.session),
    ...createDriverPortalPayment(db, access.session),
    ...createDriverPortalMutations(db, access.ownsEntry),
    ...createDriverPortalChanges(db, access.ownsEntry),
    ...createDriverPortalHealth(
      db,
      access.ownsHealthEntry,
      access.healthErasureSession,
    ),
  };
}
export type DriverPortalRepository = ReturnType<
  typeof createDriverPortalRepository
>;
