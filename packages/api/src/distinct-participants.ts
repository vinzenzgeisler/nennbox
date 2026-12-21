import {
  validateDistinctParticipants,
  type AdminEntryDetails,
  type RequestContext,
  type DistinctParticipantViolation,
} from '@nennbox/core';
import { parseChangeValue } from '@nennbox/contracts';
import type { DriverPortalRepository } from '@nennbox/adapter-postgres';
import type { CoreApiDeps } from './types.js';

/** Validate a prospective entry, combining partial writes with its stored participants. */
export function distinctEntryViolations(
  details: AdminEntryDetails,
  patch: {
    firstName?: string | null | undefined;
    lastName?: string | null | undefined;
    phone?: string | null | undefined;
    emergencyContactName?: string | null | undefined;
    emergencyContactPhone?: string | null | undefined;
    passenger?:
      | {
          firstName?: string | null | undefined;
          lastName?: string | null | undefined;
        }
      | null
      | undefined;
  },
) {
  const driver = details.driver;
  return validateDistinctParticipants({
    driver: {
      firstName: patch.firstName ?? driver.firstName,
      lastName: patch.lastName ?? driver.lastName,
      phone:
        patch.phone ?? (patch.phone === null ? null : (driver.phone ?? null)),
    },
    emergencyContact: {
      name:
        patch.emergencyContactName === undefined
          ? (driver.emergencyContactName ?? null)
          : (patch.emergencyContactName ?? null),
      phone:
        patch.emergencyContactPhone === undefined
          ? (driver.emergencyContactPhone ?? null)
          : (patch.emergencyContactPhone ?? null),
    },
    passenger: (() => {
      const passenger =
        patch.passenger === undefined ? details.passenger : patch.passenger;
      return passenger
        ? {
            firstName: passenger.firstName ?? null,
            lastName: passenger.lastName ?? null,
          }
        : null;
    })(),
  });
}

/** Verify portal ownership before consulting the tenant-scoped entry detail. */
export async function checkPortalDistinctChange(
  deps: Pick<CoreApiDeps, 'entries'>,
  portal: DriverPortalRepository,
  access: { context: RequestContext; token: string },
  entryId: string,
  changes: Partial<
    Record<'firstName' | 'lastName' | 'phone' | 'emergencyContact', unknown>
  >,
): Promise<{
  status: 403 | 404 | 422;
  body: { error: string; violations?: DistinctParticipantViolation[] };
} | null> {
  const { context, token } = access;
  if (
    !['firstName', 'lastName', 'phone', 'emergencyContact'].some(
      (key) => key in changes,
    )
  )
    return null;
  const view = await portal.view(context, token);
  if (!view?.entries.some((entry) => entry.id === entryId))
    return { status: 404, body: { error: 'Not found' } };
  // Never disclose protected identities from validation before a fresh step-up.
  if (view.stepUpLocked)
    return { status: 403, body: { error: 'step_up_required' } };
  const existing = await deps.entries.getById(context, entryId);
  if (!existing) return { status: 404, body: { error: 'Not found' } };
  if (!existing.adminDetails) return null;
  const firstName =
    changes.firstName === undefined
      ? undefined
      : parseChangeValue('firstName', changes.firstName);
  const lastName =
    changes.lastName === undefined
      ? undefined
      : parseChangeValue('lastName', changes.lastName);
  const phone =
    changes.phone === undefined
      ? undefined
      : parseChangeValue('phone', changes.phone);
  const emergency =
    changes.emergencyContact === undefined
      ? undefined
      : parseChangeValue('emergencyContact', changes.emergencyContact);
  // Let the change policy refuse malformed values normally.
  if (
    ![firstName, lastName, phone, emergency].every((item) => !item || item.ok)
  )
    return null;
  const contact =
    emergency?.ok && emergency.value && typeof emergency.value === 'object'
      ? emergency.value
      : null;
  const violations = distinctEntryViolations(existing.adminDetails, {
    ...(firstName?.ok ? { firstName: firstName.value as string } : {}),
    ...(lastName?.ok ? { lastName: lastName.value as string } : {}),
    ...(phone?.ok ? { phone: phone.value as string | null } : {}),
    ...(emergency?.ok
      ? {
          emergencyContactName: contact?.name ?? null,
          emergencyContactPhone: contact?.phone ?? null,
        }
      : {}),
  });
  return violations.length
    ? { status: 422, body: { error: 'distinct_participants', violations } }
    : null;
}
