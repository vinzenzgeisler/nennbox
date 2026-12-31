import type { MembershipScope } from './membership-scope.js';
import { teamRoles } from '@nennbox/contracts';
import { organizationId } from './context.js';
import { OrganizationId } from './context.js';

/** Stable provider failures; messages must never contain credentials or tenant data. */
export type ProviderErrorCode =
  | 'not_configured'
  | 'invalid_input'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'unavailable'
  | 'conflict'
  | 'internal';

export class ProviderError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'ProviderError';
  }
}

export interface ExternalIdentity {
  readonly issuer: string;
  readonly subject: string;
  readonly email?: string;
  readonly emailVerified?: boolean;
  readonly displayName?: string;
}

/** Verifies credentials but does not grant roles or permissions. */
export interface IdentityProvider {
  verify(credential: string): Promise<ExternalIdentity>;
}

export const membershipRoles = [
  'admin',
  'office',
  'cashier',
  'scrutineer',
  'viewer',
] as const;
export type MembershipRole = (typeof membershipRoles)[number];
export function isMembershipRole(role: string): role is MembershipRole {
  return (membershipRoles as readonly string[]).includes(role);
}

export interface MembershipBootstrap {
  readonly issuer: string;
  readonly subject?: string;
  readonly email?: string;
}

export interface MembershipRepository {
  /** Null = organization grant; empty eventIds = scoped but no accessible events. */
  resolveEventGrant?(
    identity: Pick<ExternalIdentity, 'issuer' | 'subject'>,
    organizationId: OrganizationId,
  ): Promise<{
    permissions: ReadonlySet<string>;
    eventIds: readonly string[];
  } | null>;
  /** True while the organization has no membership at all, active or not (first-start state). */
  hasNoMembers?(organizationId: OrganizationId): Promise<boolean>;
  /** Called only by the successful login completion boundary, never request resolution. */
  recordSignIn?(
    identity: Pick<ExternalIdentity, 'issuer' | 'subject'>,
    organizationId: OrganizationId,
  ): Promise<boolean>;
  resolvePermissions(
    identity: ExternalIdentity,
    organizationId: OrganizationId,
    bootstrap?: MembershipBootstrap,
    scope?: MembershipScope,
  ): Promise<ReadonlySet<string>>;
}

/** Canonical roles, shared by HTTP authorization and workflow role restrictions. */
export function permissionsForRole(
  role: MembershipRole | 'member',
): ReadonlySet<string> {
  // Legacy member is read-only during rolling upgrades; the migration renames it.
  const canonical = role === 'member' ? 'viewer' : role;
  const permissions = new Set([
    'organization:read',
    'event:read',
    'entry:read',
    'payment:read',
    'timing:read',
    `role:${canonical}`,
  ]);
  for (const permission of teamRoles[canonical].permissions)
    permissions.add(permission);
  return permissions;
}

export interface MailAttachmentReference {
  readonly objectId: string;
  readonly filename: string;
}

export interface MailAttachment {
  readonly contentId?: string;
  readonly filename: string;
  readonly contentType: string;
  readonly content: Uint8Array;
}

export interface MailMessage {
  readonly organizationId: OrganizationId;
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html?: string;
  readonly idempotencyKey: string;
  readonly from?: string;
  readonly replyTo?: string;
  readonly attachments?: readonly MailAttachment[];
}

/** Deployment authentication mail has no tenant or authorization context. */
export type DeploymentMailMessage = Omit<MailMessage, 'organizationId'>;
export interface DeploymentMailProvider {
  send(message: DeploymentMailMessage): Promise<void>;
}

export interface MailProvider {
  send(message: MailMessage): Promise<void>;
}

export interface StoredObjectRef {
  readonly organizationId: OrganizationId;
  readonly objectId: string;
  readonly contentType: string;
  readonly size: number;
  readonly sha256: string;
}

export interface StoredObject {
  readonly ref: StoredObjectRef;
  readonly body: Uint8Array;
}

/** Object identifiers are UUIDs, never caller-supplied paths/keys. */
export interface ObjectStorageProvider {
  put(input: {
    /** Reserved UUID for crash-safe output tracking. Omit for an adapter-issued ID. */
    readonly objectId?: string;
    readonly organizationId: OrganizationId;
    readonly body: Uint8Array;
    readonly contentType: string;
  }): Promise<StoredObjectRef>;
  head?(
    organizationId: OrganizationId,
    objectId: string,
  ): Promise<StoredObjectRef | null>;
  get(
    organizationId: OrganizationId,
    objectId: string,
  ): Promise<StoredObject | null>;
  delete(organizationId: OrganizationId, objectId: string): Promise<void>;
}

/** Executable, provider-neutral assertions shared by adapter contract tests. */
export async function verifyObjectStorageContract(
  storage: ObjectStorageProvider,
): Promise<void> {
  const owner = organizationId('contract_org_a');
  const foreign = organizationId('contract_org_b');
  const body = new TextEncoder().encode('storage port contract');
  const ref = await storage.put({
    organizationId: owner,
    body,
    contentType: 'text/plain',
  });
  if (
    !/^[0-9a-f-]{36}$/.test(ref.objectId) ||
    ref.organizationId !== owner ||
    ref.size !== body.length ||
    !/^[a-f0-9]{64}$/.test(ref.sha256)
  )
    throw new Error('Storage put contract failed');
  const metadata = await storage.head?.(owner, ref.objectId);
  if (
    storage.head &&
    (!metadata ||
      metadata.size !== ref.size ||
      metadata.contentType !== ref.contentType ||
      metadata.sha256 !== ref.sha256)
  )
    throw new Error('Storage head contract failed');
  const result = await storage.get(owner, ref.objectId);
  if (
    !result ||
    result.ref.sha256 !== ref.sha256 ||
    result.ref.contentType !== ref.contentType ||
    result.body.length !== body.length ||
    result.body.some((value, index) => value !== body[index])
  )
    throw new Error('Storage get contract failed');
  if ((await storage.get(foreign, ref.objectId)) !== null)
    throw new Error('Foreign organization must not read object');
  let rejected = false;
  try {
    await storage.get(owner, '../etc/passwd');
  } catch (error) {
    rejected = error instanceof ProviderError && error.code === 'invalid_input';
  }
  if (!rejected) throw new Error('Invalid object identifier must be rejected');
  await storage.delete(owner, ref.objectId);
  if ((await storage.get(owner, ref.objectId)) !== null)
    throw new Error('Deleted object must not be returned');
  const reservedId = 'c4b98825-b87a-4239-932d-c094576314dc';
  const reserved = await storage.put({
    organizationId: owner,
    objectId: reservedId,
    body,
    contentType: 'text/plain',
  });
  if (
    reserved.objectId !== reservedId ||
    !(await storage.get(owner, reservedId))
  )
    throw new Error('Reserved storage identifier must be honored');
  await storage.delete(owner, reservedId);
  let invalidReservation = false;
  try {
    await storage.put({
      organizationId: owner,
      objectId: '../escape',
      body,
      contentType: 'text/plain',
    });
  } catch {
    invalidReservation = true;
  }
  if (!invalidReservation)
    throw new Error('Invalid reserved identifier must be rejected');
}
