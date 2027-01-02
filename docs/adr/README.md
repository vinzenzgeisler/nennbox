# Architecture decision records

Accepted decisions describe the intended architecture, not automatically completed
implementation. Historical context is retained; dated status sections and the
[2026-12-05 audit](../architecture/architecture-audit-2026-12-05.md) distinguish
current evidence from remaining obligations.

| ADR | Decision | Status |
| --- | --- | --- |
| [0001](0001-editions-shared-core-and-deployment-modes.md) | Editions, shared core and deployment modes | Accepted; partially implemented |
| [0002](0002-product-repository-clean-start-and-package-boundaries.md) | Clean product repository and package boundaries | Accepted; core/contracts deviation unresolved (#293) |
| [0003](0003-http-jobs-and-database-tooling.md) | Hono, Graphile Worker and Drizzle | Accepted; upload/OpenAPI targets incomplete |
| [0004](0004-event-modules-and-capabilities.md) | Event modules and capabilities | Accepted; handler completeness gap (#295) |
| [0005](0005-shared-product-composition.md) | Shared API/worker composition | Accepted; common assembly does not establish edition parity |
| [0006](0006-builtin-authentication.md) | Built-in authentication and scoped role grants | Accepted owner replacement decision; partial implementation (#248) |

[ADR 0007](0007-event-scoped-membership.md) amends ADR 0006 §5 for event-scoped Community 1.0 invitations (#444).

[ADR 0008](0008-license-and-contribution-model.md) records the AGPL-3.0-only license and DCO contribution model (#68).

ADR 0003 resolves ADR 0002's tooling choices. ADR 0005 makes the common product
assembly explicit. ADR 0006 amends the mandatory external-OIDC identity requirement
in ADRs 0001, 0002 and 0005; its unfinished requirements remain obligations.
