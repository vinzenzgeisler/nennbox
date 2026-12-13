import {
  createSetupLinkSender,
  type Database,
} from '@nennbox/adapter-postgres';
import type { ApiDeps } from './types.js';
import {
  resolveCanonicalOrigin,
  type CanonicalOrigin,
  type OrganizationMail,
  type TenantRef,
} from '@nennbox/core';

export async function mailDeliveryAvailable(
  tenant: TenantRef,
  mail: OrganizationMail | undefined,
  canonicalOrigin: CanonicalOrigin | undefined,
): Promise<boolean> {
  if (!mail || !canonicalOrigin) return false;
  const [configuration, origin] = await Promise.all([
    mail.configuration(tenant),
    resolveCanonicalOrigin(canonicalOrigin, tenant),
  ]);
  return configuration !== null && origin !== null;
}

export function setupLinkSender(
  db: Database,
  mail: OrganizationMail,
  canonicalOrigin: CanonicalOrigin,
): NonNullable<ApiDeps['sendSetupLink']> {
  const send = createSetupLinkSender(db, canonicalOrigin);
  return async (context) =>
    (await mailDeliveryAvailable(context, mail, canonicalOrigin))
      ? send(context)
      : 503;
}

export function mailCapabilities(
  mail: OrganizationMail | undefined,
  canonicalOrigin: CanonicalOrigin | undefined,
): NonNullable<ApiDeps['organizationCapabilities']> {
  return async (tenant) =>
    (await mailDeliveryAvailable(tenant, mail, canonicalOrigin))
      ? ['mail.delivery']
      : [];
}
