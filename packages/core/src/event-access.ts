import type { RequestContext } from './context.js';

export const eventAccessKinds = [
  'event',
  'entry',
  'class',
  'invoice',
  'payment',
  'change',
  'campaign',
  'ticket',
  'artifact',
  'refundIntent',
  'group',
  'template',
  'document',
  'upload',
  'slug',
] as const;
export type EventAccessKind = (typeof eventAccessKinds)[number];
export interface EventAccessResource {
  kind: EventAccessKind;
  id: string;
}
export interface EventAccessResolver {
  /** Always tenant-bound; null for missing, foreign, malformed or unsupported IDs. */
  resolveAccessEvent?(
    ctx: RequestContext,
    resource: EventAccessResource,
  ): Promise<string | null>;
}
