# Architecture

## Processes

| Process | Memory | Role |
|---|---|---|
| Main application | 512 MB, configurable | API, account and billing operations, chat and artifact persistence, AI jobs, runtime configuration and comments |
| Converter | 512 MB, separate allocation | Server-side conversion such as HTML to PDF |

The converter is an existing service. Its request contract is in [D-016](../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-016--converter-request-contract). No third process is introduced.

## Frontends

Astro and Starlight serve the site and help. Astro also serves the guest viewer, which loads published snapshots at the Cloudflare edge. Vite and React serve the signed-in chat, artifact panel and editors. Editing and PPTX generation run in the browser. [Frontend decision](../.scratch/phase-2-shared-packages/decisions.md#d-020--frontend-frameworks) · [Page map](../.scratch/phase-8-public-website-and-onboarding/spec.md#lectern-page-map)

## Main application components

| Component | Responsibility |
|---|---|
| Configuration registry | Versioned, Zod-validated configuration with a runtime admin interface |
| Chat and artifact lifecycle | Persist chats, link artifacts to their originating chat and serve signed-in artifact routes |
| AI job runner | Persist jobs and attempts in Postgres, stream progress and keep the recorded configuration version on retry |
| Billing and credit ledger | Apply verified billing events and settle approved AI actions once |
| Publication | Store guest-visible published snapshots in R2 and enforce the artifact's share grant |
| Export registry | Configured exporters with browser or converter runners |
| Import registry | Configured import handlers, MIME types and byte caps |
| Comments stream | SSE from the main application, with polling fallback |
| Adapter layer | Auth, storage and model provider adapters selected by configuration |

Business code contains no hard-coded type ids, labels, handlers, exporters or limits.

Decisions: [D-009](../.scratch/phase-4-api-foundation-and-runtime-configuration/decisions.md#d-009--everything-is-runtime-configuration), [D-011](../.scratch/phase-5-environments-ci-and-staging/decisions.md#d-011--main-app-and-converter-are-separate-processes), [D-012](../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-012--comments-over-sse-with-polling-fallback), [D-015](../.scratch/phase-1-monorepo-and-quality-baseline/decisions.md#d-015--toolchain-and-hosting).

## Data ownership

These are logical records. Spec 19 owns schema conventions, migrations, isolation and transaction rules. Feature owners below define the data's meaning and lifecycle.

| Records | Owning specs |
|---|---|
| Internal users, provider identity mapping, preferences and session linkage | 4, 19 |
| Subscriptions, entitlements, credit grants, reservations, settlement ledger and billing events | 5, 6, 19, 20 |
| Chats, artifacts, ordered slide IDs, editable content and saved revisions | 7, 11, 12, 19 |
| Original files, extracted sources, citations, reusable media, themes, templates and brand kits | 8, 9, 19, 23 |
| Durable jobs and provider attempts, progress and recovery state, and outbox events when applicable | 10, 19, 20 |
| Versioned runtime settings, publication state and audit history | 18, 19 |
| Published snapshots, share grants, comments and opt-in aggregate views | 14, 19, 30 |
| Generated exports and temporary processing objects | 13, 19, 23 |
| Guest reports, moderation and billing correction audit records | 24, 19 |
| Transactional message delivery records and product measurement inputs | 25, 30 |

[Data principles](../.scratch/phase-3-database-and-storage/spec.md#graded-rules) · [Configuration reference](../.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md#rules) · [Persistence decision](../.scratch/phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage)
