import {
  createLegalTextRepository,
  type Database,
  type LegalTextRuntimeContext,
} from '@nennbox/adapter-postgres';

export interface LegalTextWiring {
  readonly legalTextContext?: LegalTextRuntimeContext;
  readonly paymentProvider?: unknown;
}

export function createApiLegalTextRepository(
  db: Database,
  options: LegalTextWiring,
) {
  return createLegalTextRepository(db, {
    ...options.legalTextContext,
    stripeEnabled: Boolean(options.paymentProvider),
  });
}
