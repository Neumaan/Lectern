# Architecture

## Processes

| Process | Memory | Role |
|---|---|---|
| Main application | 512 MB, configurable | API, account and billing operations, chat and artifact persistence, AI jobs, runtime configuration and comments |
| Converter | 512 MB, separate allocation | Server-side conversion such as HTML to PDF |

The converter is an existing service. Its request contract is in [D-016](../01-decisions/D-016-converter-contract.md). No third process is introduced.

## Frontends

Astro and Starlight serve the site and help. Astro also serves the guest viewer, which loads published snapshots at the Cloudflare edge. Vite and React serve the signed-in chat, artifact panel and editors. Editing and PPTX generation run in the browser. [Frontend decision](../01-decisions/D-020-frontend-frameworks.md) · [Page map](page-map.md)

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

Decisions: [D-009](../01-decisions/D-009-config-driven-runtime.md), [D-011](../01-decisions/D-011-two-processes.md), [D-012](../01-decisions/D-012-comments-transport.md), [D-015](../01-decisions/D-015-toolchain.md).
