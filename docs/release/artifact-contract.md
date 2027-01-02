# Pre-release npm-pack artifact contract

Status: implementation foundation; not a public registry release or production deployment.
The source license is AGPL-3.0-only (ADR 0008).

## Version set

`product-release.json` is the canonical exact product version. The packer stages each
workspace manifest with that version and pins every internal `@nennbox/*` dependency
to it, so version changes do not require source edits across package manifests. Source
workspaces remain `private: true` (and use workspace development versions); the staged
tarballs also retain `private: true`. `npm pack` and local tarball installation work,
while npm registry publication remains blocked pending an explicit owner decision. A
release candidate is a single clean source commit plus the complete workspace tarball
set; consumers must not mix individual packages from different commits or use a moving
branch name. Packing fails if tracked source changes are present, so the recorded commit
cannot misidentify modified source bytes.

CI/Dev environment variables use the `NENNBOX_*` prefix (for example `NENNBOX_PACK_DIR`, `NENNBOX_TEST_DATABASE_URL`). Product runtime settings such as `DATABASE_URL` and `PORT` are unprefixed. Consumers such as `nennbox-cloud` depend on the `@nennbox/*` package scope and pin an immutable source commit and `product-release.json` version in their own lock file.

Run `npm ci` followed by `npm run release:pack`. Set `NENNBOX_PACK_DIR` to choose the
output directory. The command builds all workspaces, packs each product package, checks
that packed paths are restricted to runtime output (`dist`, PostgreSQL migrations,
and bundled fonts), and writes `product-artifacts.json` with:

- repository identity and full source Git commit;
- package name, exact version, tarball filename, npm integrity, and SHA-256;
- the complete list of files inside each tarball.

The manifest and tarballs are generated from the same checkout. Consumers verify the
source commit and each SHA-256 before installation. The commit identifies source bytes;
the SHA-256 detects tarball changes after packing. This initial contract does not claim
a signed GitHub build attestation or reproducible byte-for-byte builds across different
machines. Public CI has read-only permissions and no Cloud credentials or private
resource access.

## Composition boundaries

The artifact set contains the shared core, contracts, API, product UI, worker, and
provider adapters. Public `createProductApi` and `createProductWorker` factories
provide the shared composition boundary (ADR 0005). Cloud consumers must pin the
artifact set and supply trusted deployment adapters. This contract does not inventory
private implementations or establish their production readiness. Private extensions remain in the private Cloud
repository; no private implementation, asset, credential, or configuration belongs
in these packages. Tenant enablement and authorization must be evaluated server-side
for both synchronous API operations and queued work.

An extension manifest uses an exact `x.y.z` or caret `^x.y.z` compatibility range for
both core and contracts. The Cloud consumer must evaluate these ranges against the
installed package versions and fail its promotion gate on incompatibility. A manifest
is metadata, not an authorization grant or proof that runtime extension hooks exist.

Private Cloud incubation modules are a managed-service detail for Cloud subscribers
under the service agreement. There is no self-hosted deployment, support, or
individual-development offer for these private modules. A later public promotion is
an owner decision and must use a reviewed clean release, not private repository
history. Public registry publication remains a separate owner gate.
