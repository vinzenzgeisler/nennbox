/** Optional deployment-wide credential; authorization remains membership-scoped. */
export const staffPasswordPolicy = Object.freeze({
  minLength: 15,
  maxLength: 1024,
  accountAttempts: 5,
  ipAttempts: 30,
  windowMs: 15 * 60_000,
});

/** Local denylist, not a remote password disclosure/breach lookup. Case-insensitive. */
const commonPasswords = new Set(
  (
    'password password1 password12 password123 password1234 password12345 ' +
    'password123456 passwordpassword password! password123! password1234! ' +
    'password12345678 password123456789 password1234567890 password123456789! ' +
    'passwort12345678 passwort123456789 passwort1234567890 ' +
    '1234567890123456 12345678901234567 123456789012345678 1234567890123456789 ' +
    '12345678901234567890 aaaaaaaaaaaaaaa aaaaaaaaaaaaaaaa aaaaaaaaaaaaaaaaaaaa ' +
    '111111111111111 1111111111111111 000000000000000 0000000000000000 ' +
    '1234567890 12345678910 12345678901 123456789012 123456789123 ' +
    '123456789012345 0123456789 0987654321 1111111111 2222222222 3333333333 ' +
    '4444444444 5555555555 6666666666 7777777777 8888888888 9999999999 0000000000 ' +
    'qwertyuiop qwerty12345 qwerty123456 qwertyuiop123 qwertzuiop qwertzuiopü ' +
    'qwertz12345 qwertyuiopasdf asdfghjkl123 asdfghjkl; zxcvbnm123 ' +
    'abcdefghij abcdefghijkl abcdefghijklmnopqrstuvwxyz abc123456789 abcdef123456 ' +
    'aaaaaaaaaa aaaaaaaaaaaa abcabcabcabc 1234512345 123456123456 123123123123 ' +
    'iloveyou123 iloveyou1234 iloveyou12345 iloveyouforever iloveyou! iloveyou!! ' +
    'letmein123 letmein1234 letmein12345 welcome123 welcome1234 welcome12345 ' +
    'welcome123! welcome2026 administrator administrator1 admin123456 adminadmin ' +
    'adminadmin123 changeme123 changeme1234 trustno1 trustno1234 monkey12345 ' +
    'sunshine123 sunshine1234 sunshine123! football123 football1234 baseball123 ' +
    'basketball superman123 superman1234 michael123 michael1234 charlie1234 ' +
    'dragon12345 princess123 princess1234 dragonballz pokemon123 pokemon1234 ' +
    'passwort123 passwort1234 passwort12345 passwort123456 passwortpasswort ' +
    'passwort12 passwort123! passwort1234! hallohallo hallohallo1 hallohallo123 ' +
    'hallowelt123 willkommen willkommen1 willkommen123 schokolade schatz12345 ' +
    'nennbox1234 nennbox12345 nennbox123456 nennbox2026 nennbox2026! ' +
    'secretpassword mypassword mypassword123 testpassword testtesttest test123456 ' +
    'correcthorsebatterystaple'
  ).split(/\s+/),
);

export function isAcceptableStaffPassword(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > staffPasswordPolicy.maxLength)
    return false;
  return (
    Array.from(value.normalize('NFC')).length >=
      staffPasswordPolicy.minLength &&
    !commonPasswords.has(value.normalize('NFKC').toLowerCase())
  );
}

export interface StaffPasswordCrypto {
  hash(password: string): Promise<string>;
  /** Whether a supported stored hash differs from the current target policy. */
  needsRehash(hash: string): boolean;
  /** Includes a same-cost dummy verification when no credential exists. */
  verify(hash: string | null, password: string): Promise<boolean>;
}

/** Email proof consumption and credential/session changes commit together. */
export type StaffPasswordRecovery = (input: {
  email: string;
  code: string;
  clientKey: string;
  passwordHash: string;
  sessionTokenHash: string;
  userAgent?: string | null;
}) => Promise<boolean>;

export interface StaffPasswordStore {
  configured(accountId: string): Promise<boolean>;
  set(input: {
    accountId: string;
    sessionTokenHash: string;
    replacementSessionTokenHash: string;
    userAgent?: string | null;
    passwordHash: string;
    now: () => Date;
  }): Promise<'updated' | 'reauthentication_required' | 'invalid'>;
  signIn(input: {
    email: string;
    sessionTokenHash: string;
    userAgent?: string | null;
    now: () => Date;
    /** Called under the account lock; replacement commits with session issuance. */
    verify: (
      hash: string | null,
    ) => Promise<boolean | { verified: boolean; replacementHash?: string }>;
  }): Promise<boolean>;
  /** Caller has consumed a single-use mail code. Revocation + issuance are atomic. */
  reset(input: {
    accountId: string;
    passwordHash: string;
    sessionTokenHash: string;
    userAgent?: string | null;
    now: () => Date;
  }): Promise<boolean>;
}
