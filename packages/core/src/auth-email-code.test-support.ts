import type { StaffAccount } from './auth.js';
import { createStaffEmailCodeService } from './auth-email-code.js';
import {
  type StaffEmailBudget,
  type StaffEmailChallenge,
  type StaffEmailCodeCrypto,
  type StaffEmailCodeMail,
  type StaffEmailCodeStore,
  type StaffEmailCodeTransaction,
} from './auth-email-code-storage.js';

/** Serialized rollback-capable reference port, NOT evidence of PostgreSQL locking. */
export function emailCodeFixture() {
  let state = {
    budgets: new Map<string, StaffEmailBudget>(),
    challenges: new Map<string, StaffEmailChallenge>(),
    accounts: new Map<string, StaffAccount>(),
    mails: [] as StaffEmailCodeMail[],
    audits: [] as Parameters<StaffEmailCodeTransaction['audit']>[0][],
  };
  let tail = Promise.resolve();
  let time = Date.parse('2026-12-01T10:00:00Z');
  let sequence = 0;
  let creations = 0;
  let failMail = false,
    failAccount = false;
  const secrets = new Map<string, { email: string; code: string }>();
  const crypto: StaffEmailCodeCrypto = {
    issue(email) {
      const id = 'challenge-' + ++sequence;
      secrets.set(id, { email, code: (100000 + sequence).toString() });
      return { id, codeHash: 'proof-' + id, sealedCode: 'sealed-' + id };
    },
    digest(email, id, code) {
      const value = secrets.get(id);
      return value?.email === email && value.code === code
        ? 'proof-' + id
        : 'wrong-proof';
    },
    matches: (left, right) => left === right,
  };
  const store: StaffEmailCodeStore = {
    async transact(input, run) {
      const before = tail;
      let release!: () => void;
      tail = new Promise<void>((resolve) => {
        release = resolve;
      });
      await before;
      try {
        const next = structuredClone(state);
        const key = (lane: string) =>
          lane + ':' + (lane.endsWith('-ip') ? input.clientKey : input.email);
        let created = 0;
        const result = await run({
          getBudget: async (lane) => next.budgets.get(key(lane)) ?? null,
          putBudget: async (lane, value) => {
            next.budgets.set(key(lane), value);
          },
          getChallenge: async () => next.challenges.get(input.email) ?? null,
          putChallenge: async (value) => {
            next.challenges.set(input.email, value);
          },
          enqueueMail: async (value) => {
            if (failMail) throw new Error('test outbox failure');
            next.mails.push(value);
          },
          resolveVerifiedAccount: async (locale) => {
            if (failAccount) throw new Error('test account failure');
            const account = next.accounts.get(input.email);
            if (account) return account.status === 'active' ? account : null;
            const value: StaffAccount = {
              id: 'account-' + input.email,
              email: input.email,
              emailVerified: true,
              displayName: '',
              locale,
              status: 'active',
            };
            next.accounts.set(input.email, value);
            created++;
            return value;
          },
          audit: async (value) => {
            next.audits.push(value);
          },
        });
        state = next;
        creations += created;
        return result;
      } finally {
        release();
      }
    },
  };
  const service = createStaffEmailCodeService({
    store,
    crypto,
    now: () => new Date(time),
  });
  const base = {
    email: 'staff@example.test',
    clientKey: 'a'.repeat(64),
    locale: 'de' as const,
  };
  return {
    service,
    now: () => new Date(time),
    base,
    store,
    crypto,
    state: () => state,
    creations: () => creations,
    advance: (milliseconds: number) => {
      time += milliseconds;
    },
    code: (email = base.email) =>
      secrets.get(state.challenges.get(email)!.id)!.code,
    failMail: (value: boolean) => {
      failMail = value;
    },
    failAccount: (value: boolean) => {
      failAccount = value;
    },
    request: (patch: Partial<typeof base> = {}) =>
      service.request({ ...base, ...patch }),
    redeem: (code: string, patch: Partial<typeof base> = {}) =>
      service.redeem({ ...base, ...patch, code }),
  };
}
