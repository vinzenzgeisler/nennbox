# Built-in staff authentication (#248)

[ADR 0006](../adr/0006-builtin-authentication.md) defines the target. This branch
delivers persistence, email proof, delivery and an opt-in Community HTTP transport.
It does not yet replace the browser sign-in or first-administrator workflow.

## Shared composition and activation

Migrations 0059 and 0060 are generated after main's migrations 0056–0058; their
journal and snapshots are committed. The source schema reserves organization,
event and class scope. Only organization grants are resolved; reserved scopes
must never widen to organization permissions. Multiple simultaneous scoped grants
are not implemented (the existing organization/identity uniqueness remains).

`createProductApi` owns the staff repositories, crypto and Core service, not
the Community entrypoint (ADR 0005). Its optional `staffEmailCode` configuration
requires a deployment key and canonical HTTPS origin. Community env activation:
`STAFF_EMAIL_CODE_ENABLED=true`, `STAFF_EMAIL_CODE_KEY` (64 hex characters),
SMTP and an exact HTTPS `CANONICAL_BASE_URL`. Existing OIDC remains the default.
Do not enable the API without the mail worker: set
`STAFF_EMAIL_CODE_WORKER_ENABLED=true` there and provide the same key and SMTP
configuration. Cloud activation currently fails closed: authenticated Cloud
context resolution still needs its separate session integration.

## HTTP and browser credentials

- `POST /auth/email-code/request`: generic 202 accepted response, including
  malformed/unknown addresses and exhausted request budgets.
- `POST /auth/email-code/redeem`: email proof creates the account if necessary;
  invalid proofs return the same 401 response, success returns 204 with a cookie.
- `GET /auth/identity`: verified identity only; grants no membership or permission.
- `POST /auth/logout`: revokes only the presented credential and expires its cookie.
- `GET /auth/config`: adds `session: true` only when configured.

The session token is 32 cryptographically random bytes; persistence receives only
SHA-256 hex. The `__Host-nennbox-session` cookie is Secure, HttpOnly,
SameSite=Lax, Path=/ and has no Domain. Sessions have 12-hour idle and 30-day
absolute expiry. Authentication serializes with account disable and revocation.
A new sign-in revokes a previously presented cookie. Privilege-change rotation
is still an integration obligation, not provided by the HTTP slice.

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
joins an organization. The browser invitation/sign-in UI is not connected yet.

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
session creation, logout revocation and no built-in bootstrap. Live PostgreSQL
tests exercise the generated schema, concurrent proof consumption, session
revocation and reserved columns; isolated fixture tests cover account/session
locking and expiry. The normal integration runner and existing browser smoke
remain required compatibility gates.

Delivered for slice a in the browser: `sessionAuthClient` (`auth-session.ts`)
behind `AuthClient`, chosen at start-up when `/auth/config` reports `session: true`
(`selectAuthClient`); DE/EN email-code sign-in (`features/signin`) and a built-in
invitation page (`features/invitation/SessionInvitation.tsx`): link, code, explicit
consent. Passkey, Google and password controls of design brief 1 are not rendered
because they have no function yet. Still required for slice a: browser run against
SMTP (isolated smoke), Cloud session-context integration, and privilege-change
session rotation.
Slice b: first-admin setup token, SMTP readiness, seeds, then removal of mandatory
Keycloak from compose, smoke and CI. Slice c: passkeys and device management.
Slice d: optional passwords and server-side OIDC with explicit identity linking.

## Running gates on the development host

Check `free -m` before heavy commands; run one gate/stack at a time.
Use `NODE_OPTIONS=--max-old-space-size=1536` for pre-push and integration on the
8 GB host. Temporary swap can provide headroom when existing swap is exhausted;
remove it afterwards. Run `npm ci` after merging dependency changes.
Never skip the shared pre-push hook. Push-triggered CI stays on `main` only
(`scripts/pr253-review.test.ts` enforces it); a feature branch gets CI through its PR.
