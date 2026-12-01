/**
 * Scope always lives inside an organization. Event/class are reserved, not
 * implemented grants: resolvers must fail closed until resource checks exist.
 */
export type MembershipScope =
  | { readonly kind: 'organization' }
  | { readonly kind: 'event'; readonly eventId: string }
  | {
      readonly kind: 'class';
      readonly eventId: string;
      readonly classId: string;
    };
