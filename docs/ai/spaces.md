# Spaces integration

Spaces is Wanta's optional capability for websites with a platform-hosted
backend: a static site plus its own backend (database, server functions, file
storage) on its own subdomain. The host exposes `spaces_read`, `spaces_create`,
and `spaces_deploy` through the same capability kernel to OpenCode (host
invoke) and external ACP agents (MCP). It is available only with an OOMOL
runtime and an explicit current-turn team. OpenConnector credentials and a
server-selected default team are never used as fallbacks.

## Routing and consent

Use Spaces for a website requiring shared persistent data or server functions
and a database. Static pages, browser-only storage, prototypes, and frontends
with an existing backend keep their existing workflow. Ambiguous requirements
require clarification. Explicit management of an existing Space is also
supported.

`spaces_create` requires prepared source with a build script and a backend in
`backend/` (see Project shape). The agent supplies the concrete reason for
using a backend. Wanta's native structured question supplies the operation,
team, target, project, authoritative price, monthly renewal terms, and choices
to confirm, create a prototype instead, or cancel. No tool argument can grant
consent. Local automatic-approval modes do not bypass this question.

**New paid Spaces are currently blocked in production wiring.** The upstream
contract provides the price code `spaces/space/month` but no verified quote
endpoint or amount. The product decision is to require an exact amount before
creation. `SpacesServiceOptions.price` is the host-only integration point;
`electron/main.ts` deliberately supplies an unavailable price. Do not substitute
a guessed price, a model-supplied amount, or a generic billing warning. Connect
an authoritative source returning amount, currency, source, revision, and expiry
before enabling creation. The quote is checked again after confirmation.

Creation and its first deployment share one consent only in the same turn,
for the same Space, source path, and source fingerprint. Subsequent deployments
show the exact live target and backend effects. A schema change that breaks
code already deployed (renaming a column, adding a unique index to an existing
table) gets its own native question, built only from the change kinds Wanta
recognizes; the agent cannot confirm it. Account/team changes, turn
replacement, cancellation, task deletion, and shutdown invalidate pending
consent and abort host work. Restarts preserve the recovery journal, not
consent.

## Project shape

A package.json project whose `build` script produces `dist/index.html`. The
backend lives in `backend/`:

- `backend/index.ts` (or `.tsx`, `.js`, `.mjs`) default-exports a Worker
  handler (`export default { fetch }`);
- `backend/schema.ts` (or `.js`, `.mjs`) default-exports the tables declared
  with `defineSchema()` of the `@oomol-lab/spaces` package; without it the
  backend has no tables;
- `backend/backend.json`, optional, is `{ "publicPaths": [...] }`: backend
  paths reachable without signing in under team visibility. It is sent
  unchanged.

The frontend calls its backend on the same origin under `/api/*`.

The backend must bundle into one JavaScript module of at most 16 MB packed;
imports of non-JavaScript files are refused. Schema changes are additive;
dropping tables or columns or changing a column type is refused by the
service. `spaces_create` requires `backend/index.*`; `spaces_deploy` without
one deploys only the site and leaves the backend untouched. A project that
still has a `convex/` directory and no `backend/` is refused: that backend no
longer runs and must be rewritten. It is not arbitrary Node/Python/SSR
hosting. Use returned URLs; do not construct tenant domains. Team visibility
protects the website entrance, not the backend's data; application code must
enforce its own data access rules.

## Runtime and credentials

The fixed Spaces CLI 0.4.0 release provides its embedded Bun runtime. The
download uses immutable release URLs and pinned archive SHA256 checksums;
development and packaged builds use the same binary. Upstream provides macOS
and Linux builds, but no Windows build. Windows keeps the capability unavailable
without preventing the rest of Wanta from starting or packaging. The binary is
used only as its embedded JavaScript runtime (`BUN_BE_BUN=1`).

Wanta owns control-plane requests, uploads and billing consent instead of
running a stock CLI. No new OOMOL login is needed: control-plane requests use
the same in-memory session token as Wanta's managed OOCLI.

Sources are snapshotted under the turn's process directory after confirmation.
The project must be under the turn's project or artifact root; symlink escapes
are rejected. Dependencies, prior build output, local environment files, and
local credential configuration are excluded. The source fingerprint is checked
before building. Project scripts, the backend bundler and the schema module
receive an allowlisted environment and a temporary home, never the account
token or host capability bearer. The bundler replaces `process.env.NODE_ENV`
with `production` and nothing else, so no host value reaches the backend
module. Backend secrets are not provisioned from Wanta.

Archives (the backend bundle and the site) are sent straight to object storage
through a presigned URL that the control plane returns. That request carries
only the signed headers, never the account token or the team, and does not
follow redirects. The presigned URL is a credential: it is never logged,
journaled, returned to the agent or quoted in an error.

This environment separation is not an OS sandbox. A project still executes
local code when the user confirms deployment.

## Deployment and recovery

The sequence is install, bundle the backend and read its schema, build the
frontend, pack `dist/`, then upload. Nothing is uploaded before all local
steps succeed. The backend is declared (`POST .../backend-deploys`), uploaded,
committed and polled until it is `active`; only then is the site declared
(`POST .../deploy-uploads`), uploaded and committed, which queues the site job.
A backend deploy that ends as `failed`, `cancelled` or `superseded`, or that is
still pending after ten minutes, stops the deployment before the site upload;
`spaces_read` with `operation=backend_deploy` and `deployId` reads its status.

Operation journals live in the host-private `spaces/operations` directory. They
record idempotency keys before paid creation and retain Space/job IDs for
recovery, without account credentials or presigned URLs. A lost paid-create
response is reconciled by reading the original target. An unresolved operation
is not replaced with a fresh paid request. Upload declarations and commits
carry no idempotency key: a declaration is sent once, and the site upload ID is
journaled before its commit. Commits are idempotent by state, so a lost commit
response is retried once at once and, on a later confirmed call, recovered by
committing the same upload again without rebuilding; an upload that never reached storage or whose commit
window closed starts over after a new confirmation. Terminal failed jobs can be
retried after a new confirmation.

The backend and the frontend are not atomic. A site upload failure after the
backend went live reports that the new backend is live. A queued job is not
successful publication: use `spaces_read` with `operation=job` and then verify
the website's real read/write behavior. Rollback, delete, resume, public-access
changes and secret provisioning are intentionally not exposed in this initial
release.

## Verification

Run the Spaces service/client tests, question broker and host invoke tests,
workspace/tool assembly tests, and shared context tests. The service suite
exercises native consent over both transports. When `.spaces-bin/spaces` is
installed, it also runs the real embedded runtime against a fixture backend,
a mocked control plane and mocked object storage, checking install, bundle,
build and upload ordering, schema confirmation, commit recovery and credential
separation without issuing a real charge. This does not prove live backend or
billing behavior; live creation remains gated on authoritative pricing.

Use `node --experimental-strip-types scripts/download-spaces.ts` to prepare a
missing development binary. `postinstall` and `prepare:binaries` do this as well.
