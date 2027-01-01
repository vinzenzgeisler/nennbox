import type {
  StaffAccount,
  StaffSession,
  StaffSessionRepository,
} from './auth.js';

export interface StaffAccountRepository {
  /** Own-account settings; callers authenticate and supply the session owner. */
  getProfile(accountId: string): Promise<StaffAccount | null>;
  updateProfile(
    accountId: string,
    profile: { displayName: string; locale: 'de' | 'en' },
  ): Promise<StaffAccount | null>;
  /** Trusted server-only boundary: caller must have proved ownership by email code. */
  createVerified(input: {
    readonly email: string;
    readonly displayName: string;
    readonly locale: string;
  }): Promise<StaffAccount>;
  /** Atomically disable the deployment-wide account and revoke every device. */
  disable(accountId: string, now: Date): Promise<void>;
}

export interface StaffSessionStore extends StaffSessionRepository {
  /** Tighten a newly issued credential before exposing its token; never lengthen it. */
  restrictToShortSession?(tokenHash: string): Promise<void>;
  /** After sign-in only; hash is SHA-256 hex, never the cookie token. */
  create(input: {
    readonly accountId: string;
    readonly tokenHash: string;
    readonly now: Date;
    readonly userAgent?: string | null;
  }): Promise<StaffSession | null>;
  /** Validate and revoke the old session and insert its replacement atomically. */
  rotate(input: {
    readonly accountId: string;
    readonly sessionId: string;
    readonly tokenHash: string;
    readonly now: Date;
  }): Promise<StaffSession | null>;
  /** Revoke only the opaque credential presented by the browser. */
  revokeToken(tokenHash: string, now: Date): Promise<void>;
  /** Account-qualified IDs prevent revoking another account's device. */
  revoke(accountId: string, sessionId: string, now: Date): Promise<void>;
  revokeAll(accountId: string, now: Date): Promise<void>;
  /** Active sessions of one account, most recently used first. */
  listActive(accountId: string, now: () => Date): Promise<StaffSession[]>;
  /** Revoke every active session of the account except the presented one. */
  revokeOthers(
    accountId: string,
    currentSessionId: string,
    now: Date,
  ): Promise<void>;
}
