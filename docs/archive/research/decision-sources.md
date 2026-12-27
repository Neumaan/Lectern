> Historical reference. Use the [current guide](../../README.md) for ownership and the latest decisions.

# Historical decision IDs

The original register stored one graded decision per file. This lookup now points to the same IDs in the owning phases. Record new decisions directly in the phase records.

| Grade | Meaning |
|---|---|
| A | Verified by execution: a live call, hash comparison or measured run |
| B | Verified by a primary source: official documentation or specification |
| C | Confirmed by a grilling decision |

| ID | Decision | Grade |
|---|---|---|
| [D-001](../../../.scratch/phase-0-scope-and-readiness/decisions.md#d-001--configurable-product-identity) | Runtime-configurable product identity | C |
| [D-002](../../../.scratch/phase-2-shared-packages/decisions.md#d-002--four-artifact-types) | Slides-only first release and deferred artifact types | C |
| [D-003](../../../.scratch/phase-0-scope-and-readiness/decisions.md#d-003--pdf-is-an-export-format) | PDF is an export format | C |
| [D-004](../../../.scratch/phase-2-shared-packages/decisions.md#d-004--no-design-artifact-type) | No Design artifact type | C |
| [D-005](../../../.scratch/phase-9-chats-artifacts-and-library/decisions.md#d-005--standalone-app-with-artifact-panel) | Standalone app with artifact panel and per-artifact link | C |
| [D-006](../../../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-006--role-based-links-guest-comments-view-analytics) | Role-based links, guest comments, view analytics | C |
| [D-007](../../../.scratch/phase-10-sources-themes-and-brand-kits/decisions.md#d-007--nine-import-sources) | Nine import sources are in scope | C |
| [D-008](../../../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-008--export-matrix-per-artifact-type) | Export matrix per artifact type | C |
| [D-009](../../../.scratch/phase-4-api-foundation-and-runtime-configuration/decisions.md#d-009--everything-is-runtime-configuration) | Everything is runtime configuration | C |
| [D-010](../../../.scratch/phase-12-editor-presenter-and-fidelity/decisions.md#d-010--browser-first-rendering-with-the-existing-converter) | Browser-first rendering with the existing converter | C + A |
| [D-011](../../../.scratch/phase-5-environments-ci-and-staging/decisions.md#d-011--main-app-and-converter-are-separate-processes) | Main app and converter are separate processes | C |
| [D-012](../../../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-012--comments-over-sse-with-polling-fallback) | Comments over SSE with polling fallback | C |
| [D-013](../../../.scratch/phase-0-scope-and-readiness/decisions.md#d-013--evidence-grades-and-assumptions-are-separated) | Evidence, grades and assumptions are separated | C |
| [D-014](../../../.scratch/phase-0-scope-and-readiness/decisions.md#d-014--exact-duplicates-removed-by-hash) | Exact duplicates removed by SHA-256 | A |
| [D-015](../../../.scratch/phase-1-monorepo-and-quality-baseline/decisions.md#d-015--toolchain-and-hosting) | Toolchain and hosting | C |
| [D-016](../../../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-016--converter-request-contract) | Converter request contract and source routing | A + C |
| [D-017](../../../.scratch/phase-11-slide-format-and-ai-workflow/decisions.md#d-017--slide-format-is-restricted-html-with-a-json-index) | Slide format: restricted HTML with JSON index | C |
| [D-018](../../../.scratch/phase-1-monorepo-and-quality-baseline/decisions.md#d-018--runtime-languages) | TypeScript on Node 26 LTS, no Python runtime | C |
| [D-019](../../../.scratch/phase-1-monorepo-and-quality-baseline/decisions.md#d-019--monorepo-and-package-manager) | pnpm and Turborepo monorepo | C |
| [D-020](../../../.scratch/phase-2-shared-packages/decisions.md#d-020--frontend-frameworks) | Astro and Vite/React frontends on Cloudflare | C |
| [D-021](../../../.scratch/phase-5-environments-ci-and-staging/decisions.md#d-021--main-process-hosting) | Main app: one Render service at 512 MB | C |
| [D-022](../../../.scratch/phase-4-api-foundation-and-runtime-configuration/decisions.md#d-022--internal-api-contract-and-http-boundary) | Fastify, oRPC and Zod contract | C |
| [D-023](../../../.scratch/phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage) | Neon Postgres 18, Drizzle and R2 | C |
| [D-024](../../../.scratch/phase-6-accounts-and-access/decisions.md#d-024--authentication-adapter) | Clerk behind a swappable auth adapter | C |
| [D-025](../../../.scratch/phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering) | Dodo Payments with our own credit ledger | C |
| [D-026](../../../.scratch/phase-11-slide-format-and-ai-workflow/decisions.md#d-026--job-execution-rate-limits-and-progress) | In-process jobs with Upstash, no Inngest | C |
| [D-027](../../../.scratch/phase-12-editor-presenter-and-fidelity/decisions.md#d-027--editor-and-ui-libraries) | Editor and UI library set | C |
| [D-028](../../../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-028--browser-pptx-exporter) | Browser PptxGenJS PPTX exporter | C |
| [D-029](../../../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-029--pdf-export-path-with-rare-typst-fallback) | Go converter primary, rare Typst fallback | C |
| [D-030](../../../.scratch/phase-12-editor-presenter-and-fidelity/decisions.md#d-030--slide-stage-size) | 1920 by 1080 as config default | C |
| [D-031](../../../.scratch/phase-5-environments-ci-and-staging/decisions.md#d-031--observability-email-and-llm-telemetry) | Brevo, Sentry, PostHog, optional external Langfuse | C |
| [D-032](../../../.scratch/phase-1-monorepo-and-quality-baseline/decisions.md#d-032--quality-gates-guardrails-and-strictness) | Quality gates, guardrails and strictness | C |
| [D-033](../../../.scratch/phase-11-slide-format-and-ai-workflow/decisions.md#d-033--ai-and-media-adapters) | Vercel AI SDK, Mastra and media adapters | C |
| [D-034](../../../.scratch/phase-0-scope-and-readiness/decisions.md#d-034--out-of-scope-stack-evidence) | Out-of-scope stack evidence archived | C |
| [D-035](../../../.scratch/phase-14-privacy-support-and-analytics/decisions.md#d-035--share-and-view-analytics-implementation) | Share snapshots and view counters | C |
| [D-036](../../../.scratch/phase-5-environments-ci-and-staging/decisions.md#d-036--provider-budgets-never-exceed-the-process-http-budget) | Provider budgets never exceed the process HTTP budget | C |
| [D-037](../../../.scratch/phase-5-environments-ci-and-staging/decisions.md#d-037--browser-code-reports-fallbacks-through-reporterror) | Browser code reports fallbacks through `reportError` | C |
| [D-038](../../../.scratch/phase-5-environments-ci-and-staging/decisions.md#d-038--the-site-builds-with-its-settings-snapshot-and-applies-published-settings-after-load) | The site builds with its settings snapshot and applies published settings after load | C |
| [D-039](../../../.scratch/phase-5-environments-ci-and-staging/decisions.md#d-039--settings-delivery-retries-only-a-refused-conditional-write) | Settings delivery retries only a refused conditional write | C |
| [D-040](../../../.scratch/phase-5-environments-ci-and-staging/decisions.md#d-040--the-ui-kits-labels-include-every-string-it-renders) | The UI kit's labels include every string it renders | C |
| [D-041](../../../.scratch/phase-5-environments-ci-and-staging/decisions.md#d-041--workers-deploy-from-generated-wranglerjsonc-named-per-environment) | Workers deploy from generated `wrangler.jsonc`, named per environment | C |
