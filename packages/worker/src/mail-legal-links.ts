import type { MailBranding } from './mail-layout.js';

/** Tenant canonical origin is resolved by the worker, never inferred from recipient data. */
export function withLegalLinks(
  branding: MailBranding | undefined,
  origin: string | null,
): MailBranding | undefined {
  if (!origin) return branding;
  return {
    ...branding,
    imprintUrl: branding?.imprintUrl || new URL('/legal/imprint', origin).href,
    privacyUrl: branding?.privacyUrl || new URL('/legal/privacy', origin).href,
  };
}
