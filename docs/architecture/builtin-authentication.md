# Built-in staff authentication: foundation (#248)

## Current fact

[ADR 0006](../adr/0006-builtin-authentication.md) records the target direction.
This is an incremental foundation, not a working alternative sign-in method.
Existing OIDC bearer authentication, organization membership bootstrap, team
roles, invitations and participant portal sessions are unchanged.

Core now defines deployment-wide staff accounts, hash-only staff session records,
an atomic session authentication repository port and an IdentityProvider factory.
The factory returns issuer `nennbox` and the account UUID as subject, never
permissions. The existing membership repository remains the authorization boundary.
No built-in authentication endpoint, cookie middleware or database table is active.

The session policy requires a 12-hour idle timeout and a 30-day absolute timeout,
with exact expiry boundaries rejected. The pure predicate rejects revocation,
invalid dates and clock inconsistencies. A future adapter must atomically validate
both the session and active account, then touch the session without changing its
creation time; validation must serialize with revocation and account disable.
Only hashed session tokens cross the repository boundary. The future cryptographic
adapter must generate 32 random bytes, encode unpadded base64url and digest the
token using the platform cryptographic primitives; no credential implementation
or third-party authentication library has been introduced in this slice.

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

## Follow-up obligations (ordered integration slices)

1. Coordinate the generator/journal migration ordering with other active branches.
   Add deployment-global accounts, email challenges, passkeys, external identity
   links and hash-only sessions. Add organization grant scope storage with reserved
   event/class shape and appropriate constraints. Do not silently rewrite existing
   OIDC identities, memberships or invitations.
2. Implement the transactional session adapter with concurrency/integration tests:
   replay and expiry, revocation racing authentication, disable racing refresh,
   independent devices, rotation on sign-in and privilege changes, and absolute
   lifetime across touches. Implement cryptographic token generation/digestion
   with the standard library, not handwritten cryptography.
3. Implement default email-code request/verification and mail delivery using the
   existing mail infrastructure: six digits, hashed storage, ten-minute lifetime,
   single use, five attempts, uniform responses, IP/email budgets and back-off,
   audit events and verified-account creation. Prove concurrent redemption cannot
   reuse a challenge. Keep codes usable despite optional password lockout.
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
