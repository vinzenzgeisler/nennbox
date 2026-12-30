import {
  createPublicRegistrationService,
  type Database,
} from '@nennbox/adapter-postgres';

import type { PublicRegistrationService } from './services.js';

/** Only the read port is exposed; preview needs no mail, payment or public origin. */
export function createRegistrationPreviewReader(
  db: Database,
): Pick<PublicRegistrationService, 'getPreviewForm'> {
  const { getPreviewForm } = createPublicRegistrationService(db, {
    canonicalOrigin: async () => null,
  });
  return { getPreviewForm };
}
