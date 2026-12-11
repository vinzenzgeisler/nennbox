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
