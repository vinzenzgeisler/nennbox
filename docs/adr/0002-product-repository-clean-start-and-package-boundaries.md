# ADR 0002: Product repository, clean start, and package boundaries

> Product name at the time: nennbox; since 2026-10-29: NENNBOX.

- Status: Accepted when merged; the repository owner decided the Cloud placement
  (private repository) on 2026-10-27
- Date: 2026-10-27
- Scope: Repository and package structure; amends the target ownership rows of the
  [repository and module map](../architecture/repository-module-map.md)
- Related: [ADR 0001](0001-editions-shared-core-and-deployment-modes.md), issues #52
  and #53

## Context

**Current fact:** [ADR 0001](0001-editions-shared-core-and-deployment-modes.md) fixes
the editions, the shared core, server-authoritative tenant context, and the
permission/entitlement/capability split. Its
[module map](../architecture/repository-module-map.md) assumed that the MSC backend
and frontend would later be renamed or transferred into public nennbox product
repositories, and that this repository would stay documentation-first.

**Current fact:** The repository owner has since decided that
`vinzenzgeisler/nennbox` is the single future product repository and that nennbox
is a clean rebuild. `MSC-Event-Backend`, `MSC-Event-Frontend`, and
`MSC-Event-Signing-Terminal` remain read-only functional and technical references.
`MSC-Event-CLI` is out of scope. Issue #52 proposes an npm-workspaces monorepo.

This ADR records the structural consequences of that decision. It does not change
any decision of ADR 0001.

## Decision

### Repository

`vinzenzgeisler/nennbox` is the single public product repository. It contains the
shared domain core, the HTTP application, the workers, the product web application,
public provider adapters, and the Community distribution.

MSC code is not migrated or copied wholesale. A behavior adopted from an MSC
repository is re-implemented against nennbox contracts, and the issue names the
reference it was derived from. Importing MSC *data* into a nennbox organization is a
separate migration concern (issue #2) and is not excluded by this decision.

### Cloud on AWS in a private repository

nennbox Cloud runs on AWS. As ADR 0001 requires, Cloud production infrastructure
and the Cloud control plane stay private. They live in a private repository with the
allocation label `vinzenzgeisler/nennbox-cloud`:

- AWS CDK stacks, environment configuration, and deployment workflows;
- the Cloud runtime assembly (for example Lambda or container entry points that wire
  public packages to AWS adapters);
- the control plane (organizations, domains, memberships, subscriptions, billing,
  platform operations).

The private repository consumes immutable, exactly versioned npm-pack artifacts and
their public source commit identities from this repository; no public registry is
required for this initial integration. It does not copy or fork domain behavior.
Reusable, secret-free AWS adapters, such as Cognito, SES, and S3 implementations of
core ports, may stay public in this repository as `packages/adapter-*`.
Private repository existence is not evidence of a running Cloud platform. This
public ADR defines the boundary, not the current private implementation inventory
or the authoritative website deployment source.

### Packages

Packages follow the dependency direction of the module map:

| Package | Contents | May depend on |
|---|---|---|
| `packages/core` | Domain model, use cases, ports, request/job context type, capability evaluation | No product package; no I/O or provider SDKs |
| `packages/contracts` | Versioned HTTP, bootstrap, and job-message schemas and their types | No product package |
| `packages/api` | HTTP application and shared product assembly | `core`, `contracts`, adapters and `artifacts` at composition boundaries |
| `packages/worker` | Job runtime, domain handlers and shared product assembly | `core`, `contracts`, adapters and `artifacts` at composition boundaries |
| `packages/app` | Product web application | `contracts`, `ui`; never server packages |
| `packages/ui` | Shared presentation primitives and design tokens | No server packages |
| `packages/artifacts` | Shared document/artifact generation | `core` |
| `packages/adapter-*` | Provider implementations of core ports (for example PostgreSQL, OIDC, SMTP, S3-compatible storage, Cognito, SES) | `core` |

There is no catch-all `shared` package. A shared type is either domain (`core`) or
wire format (`contracts`). The web application never imports `core`, so domain rules
are enforced on the server and not bundled as client-side authority.

Adapter packages are introduced by the issues that add the corresponding ports
(#36, #54, and #55), not as empty stubs. Process assembly (selecting adapters
from validated deployment configuration) lives in the `api` and `worker` entry
points for Community, and in `nennbox-cloud` for Cloud.

Package boundaries are checked automatically in CI. **Known deviation:**
`packages/core/package.json` and `src/providers.ts` depend on `contracts`, while
the original core row above forbids product dependencies. The current
`.dependency-cruiser.cjs` permits core/contracts coupling. This is not an accepted
exception: [#293](https://github.com/vinzenzgeisler/nennbox/issues/293) requires an
explicit boundary decision or correction. Green boundary checks do not resolve it.

### Tooling

- Node.js 24 LTS and npm workspaces with `"workspaces": ["packages/*"]`. Internal
  dependencies use the version range `"*"`; npm does not support the `workspace:`
  protocol.
- TypeScript in strict mode with project references, so that `npm run typecheck`
  and `npm run build` respect package boundaries.
- Vitest as the test runner, and React with Vite for `packages/app`. Both are proven in
  the MSC references.
- Root scripts `lint`, `typecheck`, `test`, and `build` run across all workspaces.

### Runtime neutrality

`api` and `worker` run as ordinary Node.js processes. Serverless entry points are
Cloud assembly concerns and must not shape the core or HTTP application.

### Community distribution

The Community edition follows common open-source self-hosting practice:

- versioned OCI container images published from this repository;
- the reference root `docker-compose.yml`, with self-hosting instructions under
  `docs/self-hosting/` and release tooling in `.github/workflows/`; source tooling
  is not proof of a published or supported release;
- configuration through documented environment variables and secret files, validated
  at startup;
- built-in email-code staff authentication per [ADR 0006](0006-builtin-authentication.md),
  with optional legacy OIDC during transition; SMTP, local/S3-compatible storage,
  and PostgreSQL adapters remain deployment configuration.

A development Compose file (PostgreSQL, mail capture, S3-compatible storage) is
introduced together with the first persistence or adapter work that needs it.

### CI

A single `ci.yml` workflow exposes named required checks: lint, typecheck, test,
build, the package-boundary check, and the existing documentation validators. The
`core (community)` and `core (cloud)` matrix jobs from the
[required CI coverage](../architecture/ci-coverage.md) are now defined in `ci.yml`. See that document for the distinction between
implemented jobs and the full release contract; job definitions are not run evidence.

### Repository identity guard

The repository identity check from #53 accepts both HTTPS and SSH forms of
`vinzenzgeisler/nennbox` locally. In GitHub Actions it compares `GITHUB_REPOSITORY`
instead of the Git remote. It is an agent and contributor safety net, not a security
boundary.

## Resolved tooling and open decisions

These choices are needed before the work that depends on them. Each one needs its own
ADR or an explicit decision on its issue. The HTTP framework, job mechanism, and
database tooling are decided in
[ADR 0003](0003-http-jobs-and-database-tooling.md); the license is tracked in #68.

Resolved by ADR 0003: Hono for HTTP, Graphile Worker for jobs/outbox, and Drizzle
for database tooling. These are no longer open choices.

- the open-source license of this public repository (before the first Community
  release)

## Consequences

- The target ownership table in the
  [repository and module map](../architecture/repository-module-map.md) reflects this
  decision.
- ADR 0001's statement that enforced module boundaries and contracts come first
  remains satisfied, because boundaries are enforced from the first product commit.
- Issue #52 must drop the root CDK directory, placeholder Compose services, the
  `shared` package, and `workspace:*` references before implementation.
- Issue #53 must target `vinzenzgeisler/nennbox` and use `GITHUB_REPOSITORY` in CI.
- Cloud issues that need AWS infrastructure are implemented in `nennbox-cloud`.
  Their shared domain parts, such as organization scoping, still land here.
