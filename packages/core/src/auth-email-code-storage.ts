import type { StaffAccount } from './auth.js';

export const staffEmailCodePolicy = Object.freeze({
  lifetimeMs: 10 * 60_000,
  maxAttempts: 5,
  resendAfterMs: 60_000,
  budgetWindowMs: 10 * 60_000,
  requestIpLimit: 30,
  requestEmailLimit: 5,
  verifyIpLimit: 100,
  verifyEmailLimit: 20,
  backoffBaseMs: 1_000,
});

export interface StaffEmailChallenge {
  readonly id: string;
  readonly codeHash: string;
  readonly locale: 'de' | 'en';
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly attempts: number;
  readonly consumedAt: Date | null;
  readonly nextAttemptAt: Date | null;
}

export type StaffEmailBudgetLane =
  'request-ip' | 'request-email' | 'verify-ip' | 'verify-email';
export interface StaffEmailBudget {
  readonly startedAt: Date;
  readonly count: number;
}

export interface StaffEmailCodeCrypto {
  issue(email: string): { id: string; codeHash: string; sealedCode: string };
  digest(email: string, challengeId: string, code: string): string;
  matches(stored: string, supplied: string): boolean;
}

/** Deployment-global mail intent. No plaintext code, hash, account ID or tenant hint. */
export interface StaffEmailCodeMail {
  readonly recipient: string;
  readonly challengeId: string;
  readonly locale: 'de' | 'en';
  readonly expiresAt: Date;
  readonly idempotencyKey: string;
  readonly sealedCode: string;
}

export interface StaffEmailCodeTransaction {
  /** IP lanes share clientKey across all emails; email lanes share normalized email across IPs. */
  getBudget(lane: StaffEmailBudgetLane): Promise<StaffEmailBudget | null>;
  putBudget(lane: StaffEmailBudgetLane, value: StaffEmailBudget): Promise<void>;
  getChallenge(): Promise<StaffEmailChallenge | null>;
  /** Replace the email's current challenge, invalidating every previous code. */
  putChallenge(value: StaffEmailChallenge): Promise<void>;
  enqueueMail(value: StaffEmailCodeMail): Promise<void>;
  /**
   * Only after matching/consuming a challenge, in this SAME transaction.
   * Return the existing active account or create one with verified email,
   * empty display name and saved locale. Never overwrite or enable an account.
   * A disabled account returns null. Do not consult password/passkey lockouts.
   */
  resolveVerifiedAccount(locale: 'de' | 'en'): Promise<StaffAccount | null>;
  audit(value: {
    action: 'request' | 'redeem';
    outcome: 'accepted' | 'rejected' | 'limited';
    now: Date;
  }): Promise<void>;
}

export interface StaffEmailCodeStore {
  /**
   * Atomic, rollback-on-error transaction, serialized across all replicas.
   * Lock shared IP/email budget keys in deterministic order, then this email's
   * challenge, then account (before sessions if added). Never lock sessions first.
   * Keys must not depend on challenge ID, password lockout or account existence.
   * Re-read after acquiring locks. Persist challenge + budgets + outbox + audit +
   * verified-account resolution together; no external mail/network calls here.
   * A consumed challenge cannot be accepted by another concurrent redemption.
   * Bound budget/challenge retention; do not log codes, digests or sealed payloads.
   */
  transact<T>(
    input: { email: string; clientKey: string },
    run: (transaction: StaffEmailCodeTransaction) => Promise<T>,
  ): Promise<T>;
}
