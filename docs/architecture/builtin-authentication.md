# Built-in staff authentication (#248)

[ADR 0006](../adr/0006-builtin-authentication.md) defines the target. Main (#254)
delivers persistence, email proof, delivery, the Community HTTP transport, the
browser sign-in (German/English), invitation acceptance without an operator step and
the first-administrator setup. Keycloak is gone from compose, the smoke stack and CI;
external OIDC stays an optional legacy path until slice d.

## Shared composition and activation

Migrations 0059 and 0060 are generated after main's migrations 0056–0058; their
journal and snapshots are committed. The source schema reserves organization,
event and class scope. [ADR 0007](../adr/0007-event-scoped-membership.md) adds explicit event assignments
for Community 1.0; class scopes remain reserved and cannot widen to organization
permissions. The legacy resolvePermissions method stays organization-only;
resolveEventGrant supplies the explicit event set and role permissions to the
central admin scope boundary. Multiple simultaneous role grants are not
implemented (the existing organization/identity uniqueness remains).

`createProductApi` owns the staff repositories, crypto and Core service, not
the Community entrypoint (ADR 0005). Its optional `staffEmailCode` configuration
requires a deployment key and canonical HTTPS origin. Community env activation:
`STAFF_EMAIL_CODE_ENABLED=true`, `STAFF_EMAIL_CODE_KEY` (64 hex characters),
SMTP and an exact canonical origin: HTTPS, or plain HTTP only on a loopback host
(`isSecureStaffOrigin`; local stacks and the smoke run). `community-up.sh` and the
smoke scripts enable it by default. Without it the legacy OIDC path is unchanged.
Do not enable the API without the mail worker: set
`STAFF_EMAIL_CODE_WORKER_ENABLED=true` there and provide the same key and SMTP
configuration. Cloud activation currently fails closed: authenticated Cloud
context resolution still needs its separate session integration.

## Passkey enrollment freshness and host capability

Registration options and completion require a genuine sign-in in the last five
minutes or an inline email-code/existing-passkey proof for the exact active session.
The explicit authenticatedAt (genuine sign-in/recovery) or separate provenAt
(session-bound inline proof) is the evidence, never cookie createdAt. Credential
changes and generic cookie rotation inherit the original proof timestamp and
cannot extend its five-minute window. Existing sessions without explicit evidence
fail closed until a new sign-in or inline proof; the migration deliberately does
not backfill cookie issuance as authentication. Activity only touches lastSeenAt
and never extends freshness or the immutable absolute lifetime. Both boundaries
recheck active account, active session, account ownership and freshness under the
account/session locks; completion rechecks freshness after cryptographic verification.
The stored registration-challenge token digest is domain-separated and bound to the
concrete session digest. Another fresh session cannot redeem it or refresh an older
one. No raw session token is persisted. The browser offers inline proof when the server returns reauthentication_required,
then resumes registration without logout or navigation. `/auth/step-up/email-code/*`
binds the mailed proof to the requesting session; `/auth/step-up/passkey/*` binds
the WebAuthn challenge to that account and session. Neither proof issues a new cookie.

GET /auth/passkeys/capabilities reports canonical RP-host suitability without account
data. IP addresses, public suffixes, malformed hosts and non-local HTTP hosts fail
closed; localhost remains supported for local browser tests. Both the sign-in entry
and security page use this capability, not just browser API detection. Anonymous
rejections and admission limits use fixed-cardinality, bounded process-local log
aggregates, in addition to transactional account audit events for verified paths.

## HTTP and browser credentials

- `POST /auth/email-code/request`: generic 202 accepted response, including
  malformed/unknown addresses and exhausted request budgets.
- `POST /auth/email-code/redeem`: email proof creates the account if necessary;
  invalid proofs return the same 401 response, success returns 204 with a cookie.
- `GET /auth/identity`: verified identity only; grants no membership or permission.
- `POST /auth/logout`: revokes only the presented credential and expires its cookie.
- `GET /auth/config`: adds `session: true` only when configured, and `setup: true`
  only while a setup token is held and the organization has no membership at all.
- `POST /auth/setup`: first administrator (below).

The session token is 32 cryptographically random bytes; persistence receives only
SHA-256 hex. The `__Host-nennbox-session` cookie is Secure, HttpOnly,
SameSite=Lax, Path=/ and has no Domain. Sessions have 12-hour idle and 30-day
absolute expiry. Authentication serializes with account disable and revocation.
A new sign-in revokes a previously presented cookie. The first admin claim revokes
all pre-grant sessions under the account lock in the membership transaction, then
issues a fresh cookie. Subsequent role or membership status changes revoke all
built-in account sessions atomically in the membership transaction. Authentication reads its clock only after acquiring account and session
locks; rejected credentials are not retried. Session issuance, newly revoked sessions
and the first admin claim write correlated UUID-only audit events in the mutation
transaction, using the existing 30-day audit retention.

Code endpoints and logout require an exact canonical Origin. Other mutating
cookie-authenticated requests require the same check. An Authorization header
takes precedence and cannot downgrade an invalid bearer to a cookie. Cookie
responses are non-cacheable. Untrusted forwarding headers cannot select rate
limit identity; the socket peer and configured trusted proxies determine it.
The HTTP transport imposes a 2 KB JSON body limit and a shared admission budget,
in addition to Core's per-IP/per-address request and verification budgets.
Storage/provider errors are replaced with a constant 503 response.

Built-in identity never triggers OIDC first-admin bootstrap. Memberships and
permissions remain the sole authority. Existing invitation redemption verifies
the authenticated email and requires explicit join consent; sign-in alone never
joins an organization. The browser invitation page requests explicit acceptance
after sign-in before redeeming the invitation.

## First administrator

`SETUP_TOKEN` must contain 32–200 URL-safe characters (`A–Z`, `a–z`, `0–9`, `_`,
`-`), matching the browser's fragment and manual-entry validation. Invalid configured
tokens fail API startup without logging the secret. When unset, a random token is
generated at API start and printed once as a `/setup#token=…` link. The token is held
in memory only. `POST /auth/setup`
takes `{token, email, code}`: the token is compared as fixed-length digests, the
usual email proof consumes the code, and the existing serialized bootstrap claim in
the membership repository creates the single admin membership (it refuses once any
membership, even a disabled one, exists). Every failure answers the same 401
`invalid_setup`; attempts share the per-client admission budget (10 per minute). On
success the token is dropped and a session cookie is set. `OIDC_BOOTSTRAP_*` is only
required by the legacy OIDC path. The browser page `/setup` reads the token from the
URL fragment, removes it from the address bar and offers the setup only while
`/auth/config` says `setup: true`.

## Browser

`selectAuthClient` runs before the app mounts: `/auth/config` with `session: true`
installs `sessionAuthClient`; otherwise the OIDC client stays. The session client
sends no bearer token. A fresh email proof is recorded once (`POST /auth/session`)
after membership is confirmed, and for an invitation only after explicit consent.
An account without membership gets "Noch kein Verein" instead of an empty admin
shell. Parallel requests of one browser queue on the session lock; the cookie
authenticator retries a lock-queue loser with a fresh clock reading (three attempts),
because the adapter deliberately refuses a `lastSeenAt` later than the request's
clock.

## Email proofs, transactions and delivery

Codes contain six random digits, expire after ten minutes, are consumed once,
and allow at most five attempts with backoff. Proofs use keyed HMAC with
deployment-key-derived purpose separation; low-entropy code digests are not
offline-verifiable without that key. The mail outbox holds an authenticated
AES-256-GCM envelope, never a plaintext code. Plaintext exists only during SMTP
delivery. There is no account lookup when requesting a code, so account existence
is not exposed. A verified email does not imply any organization membership.

PostgreSQL transactions take sorted advisory budget locks (namespace 24801),
then the address challenge lock (24802), then account and session row locks.
Concurrent redemption commits at most one account/proof consumption. Attempts,
budgets, challenge changes, minimal authentication audit and encrypted outbox
changes are atomic. Audit contains actions, outcomes and times, not credentials,
email addresses, raw IP addresses or delivery payloads.

Graphile jobs receive only an outbox UUID. Delivery rechecks challenge ownership,
expiry, attempt count and replacement under the challenge lock before decrypting.
The lock is held through bounded SMTP and completion; SMTP latency can block
authentication for that address for the configured transport timeout. Retries
use exponential backoff, stop after five sends or expiry, and discard stale
envelopes. A crash after SMTP acceptance but before commit may duplicate delivery:
delivery is at-least-once, not exactly-once. Cleanup runs every five minutes.
Rotate the shared key only with a deliberate strategy for outstanding challenges.

## Verification and remaining slices

HTTP tests cover uniform responses, strict Origin, cookie attributes, hash-only
session creation, logout revocation, the setup route and no built-in bootstrap
through ordinary sign-in. Live PostgreSQL tests exercise the generated schema,
concurrent proof consumption, session revocation and reserved columns. Browser
specs (`packages/app/e2e`) sign in once in `global-setup.ts` through the real
screens (first-administrator setup on a fresh stack, code sign-in otherwise, codes
read from Mailpit) and give every spec that session; `team-lifecycle.spec.ts` walks
the invitation from link to accepted membership with a brand-new account.

Slice c adds Community passkeys through `@simplewebauthn`, conditional autofill,
named credentials and device-session management under Konto → Sicherheit. RP-ID
and expected Origin derive from the canonical URL. Server-side five-minute
challenges are single-use, including failed verification. Registration and
credential mutations are account-scoped, sign-in requires user verification, and
HTTP/IP, credential and serialized account budgets limit attempts. Audit stores
UUID correlations only, never credential keys or challenges. Virtual-authenticator
unit tests, PostgreSQL integration and CDP WebAuthn browser tests cover these paths.

Community passwords (#343) are optional per account and required for Community 1.0.
`GET /auth/password` reports only the current cookie account’s configuration;
`POST /auth/password` sets/changes it with the same transactional five-minute
freshness check as passkey enrollment, atomically revoking prior sessions and
issuing a replacement cookie. `POST /auth/password/sign-in` issues a session
only after native Argon2id verification under the account lock. Unknown, unset,
disabled, incorrect and rate-limited credentials share a 401 invalid_credentials
response; missing credentials use a same-cost dummy verification. Shared PostgreSQL
token buckets allow five attempts per normalized email and thirty per IP over fifteen
minutes, replenishing continuously. Email-code recovery has independent budgets.
`POST /auth/password/reset` consumes a mail code, changes the hash, revokes all
previous sessions and inserts the replacement in one transaction (the existing
repository transactions become savepoints). Failed issuance rolls back the proof
as well as credential/session mutations; concurrent redemption succeeds once.
Session-bound step-up codes cannot be used for reset or ordinary sign-in.
Credentials are deployment-global; neither method grants a tenant membership.

Passwords require at least 15 NFC-normalized Unicode code points because they
are a single-factor sign-in method (NIST SP 800-63B-4); the input cap is 1024
UTF-16 units, comfortably above 64 characters. Whole-password blocklist comparison
is case-insensitive; no composition restrictions, forced periodic changes or
trimming are applied. Password-manager autofill and paste remain available.

The maintained `@node-rs/argon2` native library avoids a new handwritten primitive
and supplies random salts and constant-time verification. Parameters follow RFC 9106’s
memory-constrained recommendation (Argon2id v19, 65536 KiB, t=3, p=4, 32-byte output).
No suitable existing password-hashing package was present; Argon2id implements
the owner/ADR decision instead of introducing a custom hash construction. Lockfile
entries are the library and its optional platform binaries, not extra application
dependencies. Native packaging is verified by the normal product Docker build.
Two concurrent native operations per process bound resource use; overload is a
generic 503, not an unbounded password queue. The local small denylist covers common
German/English defaults and sequences; it is not an exhaustive breached-password
database. Audit contains only action/outcome/time and UUID correlations, never
passwords, hashes, codes, email addresses, raw IPs or cookies.

Still open: Cloud session-context integration and complete parity evidence (Cloud
stays fail-closed), and server-side OIDC with explicit identity linking (then
`adapter-oidc` and `OIDC_BOOTSTRAP_*` can go). External OIDC is outside Community
1.0; its controls remain hidden. #248 remains open.

## Review proof (2026-12-21, #367)

The targeted real-stack browser run passed password setup, incorrect-password
feedback, password sign-in, mail-code reset and actual prior-device revocation;
passkey lifecycle/device revocation; and fresh, inline-email and inline-passkey
registration proofs. The explicit passkey lifecycle additionally passed three
consecutive isolated runs. Password reset and inline-email registration each
also passed three consecutive isolated runs after requiring a newly delivered
mail ID, excluding every message already present before requesting the new code.
This prevents the mail-clock tolerance from selecting a consumed sign-in code;
server-side single-use and resend protections stay unchanged.
The Vite proxy forwards both `/auth/password` and
`/auth/step-up`; a real-proxy regression checks every new route. Reset inputs
keep their short accessible name separate from the policy description.

Browser fixtures own unique invited accounts, never the shared administrator.
To model elapsed time without waiting, only that account's consumed mail proof
has all its timestamps shifted together, preserving the ten-minute lifetime and
resend policy. Existing-passkey proof is followed by enrollment on a second
virtual authenticator (the first is correctly excluded). Its response wait starts
only when proof is submitted, not while waiting for mail. Explicit-button lifecycle
contexts disable conditional mediation to prevent legitimate autofill from racing
the click; production autofill and its unit coverage remain unchanged.

Rendered Q2Anmelden and Q4Methoden from the binding authentication design handoff
and directly inspected them alongside actual sign-in and security images at
1440/390 CSS pixels; the reset view was also inspected at 390. Security is reopened
through each width's real navigation before capture. No horizontal overflow,
overlapping actions or new nonfunctional controls remain. Local images stay in
`.openclaw/evidence/passwords`, with recovery-code content masked.

Remaining design differences are explicit: the existing product wordmark,
shared input/focus/type styles, desktop dialog and mobile bottom-sheet shell
are retained rather than recreating the reference showcase. Passkey email/last-used
hints are not invented without stored data. Google/OIDC and unimplemented help,
legal and status links are hidden; the actual Community host label and working
language switch replace the Cloud footer. Q4 reset links are single-use mail
codes here, and its example seven-character rule is superseded by NIST's fifteen.
Password visibility toggles from that showcase are not implemented or displayed.

## Running gates on the development host

Check `free -m` before heavy commands; run one gate/stack at a time.
Use `NODE_OPTIONS=--max-old-space-size=1536` for pre-push and integration on the
8 GB host. Temporary swap can provide headroom when existing swap is exhausted;
remove it afterwards. Run `npm ci` after merging dependency changes.
Never skip the shared pre-push hook. Push-triggered CI stays on `main` only
(`scripts/pr253-review.test.ts` enforces it); a feature branch gets CI through its PR or, earlier, through
`gh workflow run ci.yml --ref <branch>` (`workflow_dispatch`).
