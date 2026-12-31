/**
 * Scope always lives inside an organization. Event grants require the explicit
 * event-assignment resolver; the legacy permission resolver never widens them.
 * Class grants remain reserved and fail closed.
 */
export type MembershipScope =
  | { readonly kind: 'organization' }
  | { readonly kind: 'event'; readonly eventId: string }
  | {
      readonly kind: 'class';
      readonly eventId: string;
      readonly classId: string;
    };
