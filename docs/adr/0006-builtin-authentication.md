# ADR 0006: Built-in authentication and scoped role grants

- Status: Accepted (owner decision 2026-11-29: replace Keycloak); partially implemented
- Scope: How staff sign in to NENNBOX in Community and Cloud, sessions, invitations,
  first administrator, external identity providers, role grants with scope
- Related: ADR 0001 (editions), ADR 0004 (modules), ADR 0005 (product composition),
  issues #4, #35, #240; skills oidc-admin-bootstrap / community-oidc-browser-login (superseded)

## Implementation status (2026-12-21)

The owner-authorized replacement is an accepted decision, not a claim that every
requirement below is implemented. This ADR amends the identity/OIDC requirements
of ADRs 0001, 0002 and 0005.

Implemented: configured Community email-code sign-in, cookie sessions, invitation
acceptance and first-administrator setup; Keycloak is removed from the supplied
stack. Email-code availability still requires explicit API/worker activation, a
shared key, canonical origin and working mail.

Implemented in the Community passkey slice: WebAuthn passkeys, active-device
management and atomic session revocation on role/membership changes.

Implemented for Community 1.0 (owner decision 2026-12-20, #343): optional
passwords per account alongside email code and passkeys; Argon2id, shared account/IP
limits, local common-password rejection and mail-code recovery with session revocation.
Fresh sign-in or an inline session-bound email/passkey proof authorizes credential
changes for five minutes (#363), without signing out.

Incomplete: Cloud session-context integration and server-side OIDC with explicit
linking. External OIDC is not in Community 1.0. Legacy bearer verification remains
and takes precedence over cookies.
These are obligations in [#248](https://github.com/vinzenzgeisler/nennbox/issues/248),
not completed features. See [implementation details and remaining slices](../architecture/builtin-authentication.md).
The Decision section records the target, including eventual bearer retirement and
identity parity across editions; it must not be read as current capability.

## Context

**Historical context (2026-11-29):** Community required a separate Keycloak per installation. The full-stack
audit of 2026-11-29 shows the cost: invited team members cannot join without the
operator creating a Keycloak account first, the sign-in page is English and does not
look like NENNBOX, and the Docker distribution needs a heavy extra service.
The owner decided to replace it with sign-in built into NENNBOX, identical for
Community and Cloud, with external providers remaining optional.

What already exists and stays: the `IdentityProvider` port (verifies a credential,
grants nothing), `ExternalIdentity {issuer, subject, email, emailVerified}`,
memberships per organization resolving to permissions (`permissionsForRole`), the
team/invitation domain (#240), the browser `AuthClient` abstraction, and the
participant portal's own magic-link cookie session (out of scope here).

## Decision

### 1. NENNBOX is its own identity issuer
A staff **account** is a deployment-wide record (UUID, verified email, display name,
locale). It surfaces to the rest of the system as `ExternalIdentity` with
`issuer = "nennbox"` and `subject = account id`. Memberships, permissions,
workflow role restrictions and audit stay unchanged: they already key on
issuer + subject. One account may hold memberships in several organizations (Cloud).

### 2. Sign-in methods (all server-side, in a new `auth` domain + adapters)
- **Email code** (default, always available): 6 digits, 10 minutes, single use,
  stored as hash, max 5 attempts per code. Uniform responses: the API never reveals
  whether an address has an account.
- **Passkey** (WebAuthn, recommended after first sign-in): use a maintained library
  (`@simplewebauthn/server` + `/browser`), not hand-written WebAuthn. Several passkeys
  per account, named, revocable. RP ID = the canonical admin host.
- **Password** (optional per account, required capability for Community 1.0):
  offered with built-in sessions, with no separate deployment flag. Argon2id v19
  (64 MiB, 3 passes, 4 lanes, random 16-byte salt, 32-byte output) through
  `@node-rs/argon2`; no existing hashing dependency was suitable. Native async
  verification owns the constant-time comparison; missing credentials use a
  same-cost dummy hash. Supported older Argon2id-v19 PHC parameters are verified
  within bounded costs (at most 256 MiB, 10 passes, 8 lanes; salt 8–64 bytes,
  output 16–64 bytes) and rehashed to the target policy after successful sign-in,
  atomically under the account lock. Minimum 15 Unicode code points (single-factor, NIST SP 800-63B-4), maximum 1024 UTF-16
  units, NFC normalization before hashing and local case-insensitive whole-password
  blocklist comparison; no remote password/breach lookup, composition rules or
  periodic password expiry. Password managers, paste, spaces and Unicode are allowed.
  Set/change requires fresh proof for the exact active session, revokes previous
  sessions and issues a rotated cookie atomically. Recovery consumes
  a mail code, replaces the hash and atomically revokes all previous sessions
  while issuing a new one. Additional admin-factor policy is a later scope.
- **External OIDC** (optional, deployment setting): authorization-code flow with PKCE
  run by the server, linking to an account only by (issuer, subject); first link
  requires a verified email matching an invitation or an existing account confirmed
  by email code. Keeps Keycloak, Google, Microsoft usable for those who want it.
  The current bearer-token verification path is retired.

### 3. Sessions
Opaque random session token in a `__Host-` cookie (HttpOnly, Secure, SameSite=Lax,
Path=/); only its hash is stored. Idle timeout 12 h, absolute 30 days, rotated on
sign-in and privilege change, revocable per device ("Angemeldete Geräte"), all
revoked on account disable. Mutating requests require a same-origin `Origin` check
(CSRF). `adminFetch` stops sending bearer tokens; a new `sessionAuthClient`
replaces `oidcAuthClient` behind the existing `AuthClient` interface.

### 4. Invitations and first administrator
- Invitation link → invited email gets a code → account is created on first
  successful code, then the existing explicit "join" consent redeems the invitation.
  No operator step. If the person signs in with a different address, redemption
  is refused with a clear message.
- First administrator: the first-start wizard (#35) uses a one-time setup token
  printed to the server log / set via env; it creates the first account and
  organization admin membership. Replaces `OIDC_BOOTSTRAP_SUBJECT/EMAIL`.

### 5. Roles as scoped grants

Amended for Community 1.0 by [ADR 0007](0007-event-scoped-membership.md): the owner
decision of 2026-12-30 enables explicit event assignments in addition to whole-organization
grants. Class grants remain reserved and fail closed. The original implementation
status below is historical; the event-scope ADR defines the new boundary.
Roles stay the canonical set (`admin`, `office`, `cashier`, `scrutineer` = "Abnahme
vor Ort", `viewer`); code checks **permissions**, never role names. A membership
grant gains a **scope**: `organization` (only one implemented in 1.0), with
`event:<id>` and `class:<id>` reserved in the schema and the permission resolver
signature, so class-responsible persons (planned 1.x) need no data migration.
Modules (ADR 0004) contribute permissions through their manifest as today.

### 6. Abuse protection and audit
Rate limits per IP and per email address on code request and verification, per
account on passkey/password attempts. Email-code verification uses exponential
back-off. Password sign-in/change/reset deliberately use shared PostgreSQL token
buckets per normalized email (5 attempts/15 minutes) and client IP (30/15 minutes),
with separate budgets per operation and continuous refill. This bounds bursts and
sustained guessing across API instances without extending a lockout on rejected
attempts; cleanup only removes fully refilled, inactive buckets. No permanent
account lockout; email-code sign-in/recovery keeps its independent budget. Audit events: sign-in (method,
success/failure, coarse IP/UA), new passkey, session revoked, invitation redeemed.
Personal data minimal; retention follows the general audit retention.

### 7. Editions
Identical in Community and Cloud. Cloud adds only configuration (e.g. Google as
external provider) and its tenant host routing. Mail delivery is a prerequisite;
without working SMTP the first-start wizard does not complete.

## Migration
The original migration plan assumed no production installations; this ADR does
not verify current deployment inventory. Dev/demo seeds and e2e use built-in auth.
Keycloak leaves `docker-compose`, the smoke stack and CI. Existing memberships with
`issuer = <keycloak>` are not migrated automatically; an optional OIDC link keeps
them reachable if a deployment still configures that provider. Migrations follow
the generator + journal convention and must stay forward-compatible for Cloud.

## Consequences
+ Docker distribution without Keycloak, invitations work end to end, German/
  English sign-in in NENNBOX design (design brief 1), same code in both editions.
− NENNBOX now owns credential security: sign-in code needs dedicated tests
  (unit, integration, browser incl. virtual WebAuthn authenticator) and review.
