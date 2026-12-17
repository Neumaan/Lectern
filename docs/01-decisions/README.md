# Decision register

One decision per file. A decision is written only after it is graded.

| Grade | Meaning |
|---|---|
| A | Verified by execution: a live call, hash comparison or measured run |
| B | Verified by a primary source: official documentation or specification |
| C | Confirmed by a grilling decision |

| ID | Decision | Grade |
|---|---|---|
| [D-001](D-001-product-name.md) | Runtime-configurable product identity | C |
| [D-002](D-002-artifact-types.md) | Slides-only first release and deferred artifact types | C |
| [D-003](D-003-pdf-is-export.md) | PDF is an export format | C |
| [D-004](D-004-no-design-type.md) | No Design artifact type | C |
| [D-005](D-005-standalone-app-and-panel.md) | Standalone app with artifact panel and per-artifact link | C |
| [D-006](D-006-sharing-and-comments.md) | Role-based links, guest comments, view analytics | C |
| [D-007](D-007-imports.md) | Nine import sources are in scope | C |
| [D-008](D-008-export-matrix.md) | Export matrix per artifact type | C |
| [D-009](D-009-config-driven-runtime.md) | Everything is runtime configuration | C |
| [D-010](D-010-browser-first.md) | Browser-first rendering with the existing converter | C + A |
| [D-011](D-011-two-processes.md) | Main app and converter are separate processes | C |
| [D-012](D-012-comments-transport.md) | Comments over SSE with polling fallback | C |
| [D-013](D-013-evidence-grading.md) | Evidence, grades and assumptions are separated | C |
| [D-014](D-014-dedupe.md) | Exact duplicates removed by SHA-256 | A |
| [D-015](D-015-toolchain.md) | Toolchain and hosting | C |
| [D-016](D-016-converter-contract.md) | Converter request contract and source routing | A + C |
| [D-017](D-017-slide-format.md) | Slide format: restricted HTML with JSON index | C |
| [D-018](D-018-runtime-languages.md) | TypeScript on Node 26 LTS, no Python runtime | C |
| [D-019](D-019-monorepo-and-package-manager.md) | pnpm and Turborepo monorepo | C |
| [D-020](D-020-frontend-frameworks.md) | Astro and Vite/React frontends on Cloudflare | C |
| [D-021](D-021-main-process-hosting.md) | Main app: one Render service at 512 MB | C |
| [D-022](D-022-api-contract.md) | Fastify, oRPC and Zod contract | C |
| [D-023](D-023-persistence-and-storage.md) | Neon Postgres 18, Drizzle and R2 | C |
| [D-024](D-024-auth-adapter.md) | Clerk behind a swappable auth adapter | C |
| [D-025](D-025-billing.md) | Dodo Payments with our own credit ledger | C |
| [D-026](D-026-jobs-and-progress.md) | In-process jobs with Upstash, no Inngest | C |
| [D-027](D-027-editor-and-ui-libraries.md) | Editor and UI library set | C |
| [D-028](D-028-pptx-exporter.md) | Browser PptxGenJS PPTX exporter | C |
| [D-029](D-029-pdf-export.md) | Go converter primary, rare Typst fallback | C |
| [D-030](D-030-slide-stage-size.md) | 1920 by 1080 as config default | C |
| [D-031](D-031-observability-and-email.md) | Brevo, Sentry, PostHog, optional external Langfuse | C |
| [D-032](D-032-quality-gates.md) | Quality gates, guardrails and strictness | C |
| [D-033](D-033-ai-and-media-adapters.md) | Vercel AI SDK, Mastra and media adapters | C |
| [D-034](D-034-out-of-scope-stack-evidence.md) | Out-of-scope stack evidence archived | C |
| [D-035](D-035-share-analytics-implementation.md) | Share snapshots and view counters | C |
