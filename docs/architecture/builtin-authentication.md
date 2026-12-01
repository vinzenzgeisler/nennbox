# Built-in staff authentication: persistence foundation (#248)

## Current fact

[ADR 0006](../adr/0006-builtin-authentication.md) records the target direction.
This is an incremental foundation, not a working alternative sign-in method.
Existing OIDC bearer authentication, organization membership bootstrap, team
roles, invitations and participant portal sessions are unchanged.

Core now defines deployment-wide staff accounts, hash-only staff session records,
account/session storage ports and an IdentityProvider factory.
The factory returns issuer `nennbox` and the account UUID as subject, never
permissions. The existing membership repository remains the authorization boundary.
No built-in authentication endpoint, cookie middleware or database table is active.

The session policy requires a 12-hour idle timeout and a 30-day absolute timeout,
with exact expiry boundaries rejected. The pure predicate rejects revocation,
invalid dates and clock inconsistencies. The PostgreSQL adapter atomically validates
both the session and active account, then touches the session without changing its
creation time. Its implementation and evidence boundary are described below.
Only hashed session tokens cross the repository boundary. The future cryptographic
adapter must generate 32 random bytes, encode unpadded base64url and digest the
token using the platform cryptographic primitives. Email-code cryptographic
primitives are now prepared separately below; session token generation and all
third-party sign-in method integrations remain pending.

Core also defines the host-only cookie attributes and the fail-closed Origin
predicate for future HTTP writes. Neither is wired into the API yet; these exports
are policy, not evidence that the current HTTP stack enforces cookie authentication
or CSRF protection. The Origin predicate expects the configured canonical admin
origin, never request-derived forwarding headers.

Membership resolution accepts an optional scope after the existing bootstrap
argument. Omission retains organization behavior. Event and class scopes are
reserved in the type signature and explicitly return no permissions in the
PostgreSQL adapter, before identity upsert or bootstrap can run. They are not yet
database grants or supported permission scopes.

## Prepared persistence (not activated)

`staff-auth-schema.ts` defines deployment-global `staff_account` and `staff_session`
tables with unique normalized account email, active/disabled status, hash-only
session tokens, account foreign key/index and timestamp/hash checks. There is no
organization ID or role in these records: authentication does not grant tenant
access. Existing OIDC identities, memberships and invitations are not rewritten.

`createStaffAccountRepository` is a trusted internal API: `createVerified` requires
prior proof of email ownership, normalizes with the existing team-email policy and
never upserts, overwrites or re-enables an account by matching email. Verified email
is an invariant of every persisted staff account, not an anonymous registration API.
Email-code proof now has Core orchestration, but its persistent transaction adapter
is still future work; do not wire this method directly to a public request.

`createStaffSessionRepository` prepares creation, authentication/touch, single-device
revocation, all-device revocation and atomic replacement. It accepts SHA-256 hex
hashes, never raw cookie tokens. The adapter rejects weakened timeout inputs. Both
expiry boundaries are exclusive; touches cannot reset creation or move time back.
Rotation requires a currently valid, account-qualified old session and a new digest;
a failed replacement insert rolls back the old session's revocation. This primitive
starts a fresh sign-in lifetime; privilege-change lifetime policy and atomic binding
to the membership mutation still need integration. No team mutation calls it yet.

All transactions explicitly use READ COMMITTED and the same lock order:

1. Read token ownership without locking the session (authentication only).
2. Lock the account row FOR UPDATE and check its current active status.
3. Re-read/lock the account-qualified session FOR UPDATE before validating/touching.
   Revocation and disable also acquire the account lock before updating sessions.

Ownership and creation time never change. Account disable updates status and revokes
all devices in the same transaction. Repeated revocations preserve the first timestamp.
An authentication that wins the account lock may finish before a subsequent disable;
one queued behind a committed disable/revocation must fail. This serializes the
identity decision, not an entire downstream HTTP request or membership operation.
Future session cleanup/account deletion writers must follow the same lock order.

### Evidence and migration hand-off

The lightweight SQL contract tests use real Drizzle query generation with a scripted
pg client; they check query order, account/session qualification, active identity,
expiry, hash-only writes and commit/rollback boundaries. They do not prove live DB
locking or rollback effects. `staff-auth.integration.test.ts` separately prepares
isolated test-only tables and uses real PostgreSQL waiters (`pg_blocking_pids`) to
check revocation/disable/rotation races, rollback, replay, independent devices,
foreign-device rejection and lifetime across touches. Those tests have not run under
the current host-pressure restriction. Their fixture is not a production migration
and does not substitute for generated-schema/upgrade validation.

No SQL migration, numbered snapshot or journal entry was generated here. Stripe owns
0056 and lifecycle owns 0057. After integrating those schemas, generate the next free
migration (0058 or later) through the repository's normal generator/journal workflow,
review it for auth-only changes and preservation of existing tenant/OIDC rows, then
run fresh-install/upgrade and real DB tests before activating any adapter. Account
creation is not yet composable with the email-code store contract; implement that
shared transaction boundary when adding the persistent challenge adapter.

## Prepared default email-code service (not activated)

`createStaffEmailCodeService` orchestrates request/redemption through
`StaffEmailCodeStore.transact`. Request acknowledgements are always `{status:
"accepted"}` for new/existing/disabled, malformed or limited email addresses. No
request path looks up an account. Successful requests produce a six-digit code,
a ten-minute challenge and a sealed mail intent atomically. Requesting again keeps
the old challenge during the 60-second cooldown and replaces it after that boundary.
The response contains no challenge identifier, account-existence or rate signal.
Redemption has one failure result (`invalid_code`) for missing, expired, malformed,
wrong, consumed, exhausted, disabled or throttled attempts. Only a proved address
can receive an authenticated account result; that result is not a session or grant.

Five code attempts are allowed, including malformed codes; the fifth may succeed.
Failed attempts back off for 1, 2, 4, 8 and 16 seconds. Retries during backoff do
not consume another code attempt, but consume verification rate budgets. Expiry
and backoff are checked after acquiring storage locks, not at request arrival.
Both request and verification budgets are charged independently of account or
challenge existence. The initial limits are fixed ten-minute windows: requests
30/IP and 5/email, verification 100/IP and 20/email. Email budgets span IPs and IP
budgets span emails. Denied/cooldown attempts count too; counters saturate. Exact
window boundaries reset; future/corrupt state fails closed. Password/passkey
lockouts are deliberately absent from this flow. Malformed email input creates no
persistent identity/budget keys; future HTTP admission limits must cover that path
and impose request size limits before parsing.

The store port requires deterministic IP/email budget locking before challenge
locking, then account-before-session locking where necessary. Challenge consumption,
verified-account get/create, budgets, outbox intent and method-specific audit must
commit/rollback together. Existing active profiles are preserved; disabled accounts
are never re-enabled. Concurrent redemption must yield at most one authenticated
result. The service never calls the existing standalone account repository from
inside this transaction. It creates no membership, redeems no invitation and issues
no cookie. DB implementation must add retention/cleanup, indexed unique email scope,
transactional account resolution and real parallel contract tests before use.

`createStaffEmailCodeCrypto` uses Node standard-library `randomInt(1_000_000)`,
32-byte random challenge IDs, purpose-separated HMAC-SHA-256 proof/rate keys,
`timingSafeEqual` and AES-256-GCM sealed mail envelopes with random 12-byte IVs.
A six-digit code has too little entropy for a plain unkeyed database hash: its proof
is keyed and bound to normalized email and challenge ID. The delivery envelope is
also authenticated against both. Plaintext exists only during issuance or worker
opening, never in the challenge, audit or mail intent. An explicit deployment secret
is required with no fallback. Key provisioning/rotation remains an integration gate;
replacing this key invalidates outstanding codes/envelopes and resets pseudonymous
IP budgets, so it must not be changed opportunistically at runtime. Client keys use
trusted canonical peer/proxy resolution, never body-supplied forwarding strings;
IPv6 aliases and IPv4-mapped addresses normalize before keyed pseudonymization.

Existing `MailMessage`/SMTP and `enqueueMailOutbox` were reviewed. Their persisted
outbox and provider contract require an organization, while these identities are
deployment-global. The new port therefore only records a minimal, idempotent sealed
mail intent; it neither invents an organization nor sends mail outside a transaction.
A later worker/outbox integration must reuse the SMTP transport, provide DE/EN mail
rendering and deployment SMTP configuration, check current challenge/expiry before
sending stale queued mail, and avoid persisting decrypted codes in variables/logs.
No database challenge table, mail job, route, key setting or SMTP delivery is active.

The Core tests use a serialized rollback-capable reference store and deterministic
fake crypto, not PostgreSQL or production persistence. They prove service policy and
its dependence on the atomic port, including competing redemptions and rollback.
Separate lightweight tests exercise real standard-library cryptography and envelope
tampering/context binding. PostgreSQL multi-connection single-use/attempt-budget
races, real outbox rollback/retry and HTTP/browser tests remain unexecuted obligations.

## Follow-up obligations (ordered integration slices)

1. Coordinate the generator/journal migration ordering with other active branches.
   Add deployment-global accounts, email challenges, passkeys, external identity
   links and hash-only sessions. Add organization grant scope storage with reserved
   event/class shape and appropriate constraints. Do not silently rewrite existing
   OIDC identities, memberships or invitations.
2. Execute the prepared transactional adapter DB tests and generated-schema upgrade
   checks. Integrate rotation with sign-in and privilege changes, including the
   shared membership transaction. Implement cryptographic token generation/digestion
   with the standard library, not handwritten cryptography.
3. Implement the persistent email-code store and deployment-global mail delivery
   around the prepared Core service. Prove concurrent challenge consumption, attempt
   counts, IP/email budgets, audit/outbox rollback and account creation with real DB
   connections. Keep codes usable despite optional password lockout. Do not treat
   reference-port tests as proof of production DB atomicity.
4. Wire cookie sessions, exact Origin validation for writes, logout, device
   revocation and the browser session AuthClient behind existing abstractions.
   Do not retire current bearer OIDC until server-side optional OIDC is available.
5. Connect invitation sign-in and explicit join consent without granting a role
   merely for authenticating. Add setup-token first admin and SMTP readiness to
   the first-start wizard. Test cross-organization account access and wrong-email
   redemption refusals.
6. Add passkeys using maintained SimpleWebAuthn server/browser libraries; optional
   passwords using maintained argon2id support and strength screening; optional
   server-side OIDC authorization-code + PKCE with confirmed identity linking.
7. Deliver the DE/EN sign-in/device UI against design brief 1, then migrate demo
   seeds, smoke and CI and remove mandatory Keycloak. Complete browser, virtual
   WebAuthn, migration and full regression gates before calling #248 done.

## Verification under host pressure

Use single-worker tests for the changed policies and reserved-scope behavior;
no database, dependency installation or workspace build is needed for those.
The shared pre-push hook still requires full formatting, lint, typecheck,
boundaries and test gates. Keep commits local until those gates can run with
confirmed capacity and no competing heavy stack. Do not skip hooks.
