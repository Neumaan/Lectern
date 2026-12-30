# Tech stack — adopted decisions and open detail

This document separates two things that were previously mixed:

1. **Adopted** — statements derived from graded decisions, with the decision id.
2. **Open** — remaining implementation choices and the evidence and graded decisions that constrain them.

The four files are `techstack-final.md`, `techstack-verified.md`, `techstack (8).md` and `techstack (5).md`, archived in `C:\Users\Iamha\Downloads\done\`.

## A. Adopted

### A1. Scope and boundaries

- TypeScript on Node.js 26 LTS; no Python runtime (D-018). Ruff was removed from D-015.
- Phase one releases paid Slides with upload-based generation, Dodo checkout and optional separately purchased credits. Docs, Sheets, Markdown and a standalone PDF offering are deferred (D-002, D-025).
- The phase-one interface is English, using typed message dictionaries and `Intl` formatting. Verify English, Hindi, Spanish, French and German for the initial deck language set. Enable right-to-left deck layouts after their editing and export checks pass.
- The product display name is runtime configuration. Use `apps/web/` for the main app and `packages/` for shared code, with one public package entry and private `lib/` and `tests/` (D-001, D-019).
- Everything is runtime configuration with Zod validation and an admin UI; no hard-coded ids, labels, handlers, exporters, models, providers or limits (D-009).
- Two processes: the main app at 512 MB and the existing Go converter at 512 MB (D-011). The converter is called **Gogonbutter** by the user and reached at `POST /v1/convert` (D-016). Typst is the **secondary PDF fallback**, never the primary path (D-029).
- Comments are supported; real-time multi-user editing is not (D-006).
- DocConv's advertised document extraction runs in the converter service. Source routing and verification status are in the [import spec](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md#import).

### A2. Stack by layer

| Layer | Adopted choice | Decision |
|---|---|---|
| Compiler and runtime | TypeScript 7 only, explicit `.ts` source imports, Node.js 26 LTS | D-015, D-018, D-032 |
| Workspace | pnpm + Turborepo; buildless internal `.ts` packages | D-019 |
| Lint and format | oxlint + `oxlint-tsgolint`, Oxfmt | D-015 |
| Errors | better-result for typed Results, Zod boundary validation, oRPC public error contract, Fastify request context and Pino logging | D-022, D-032 |
| Secrets and env | Infisical, `@t3-oss/env-core`, Zod-validated env | D-032 |
| Frontends | Astro + Starlight for marketing, docs and the guest viewer. Vite + React for chat, panel, editor and dashboard. A2UI for clarification and brand or template conflicts. Hosted on Cloudflare. | D-020 |
| Routing and UI | TanStack Router and Query, Zustand + Immer, XState, Tiptap, react-moveable, Recharts, shadcn/ui with Base UI, UI SDK for [selected controls](../.scratch/phase-2-shared-packages/ui-sdk-migration-spec.md), Tailwind v4, Lucide. Use shadcn AI Elements for supported chat patterns. | D-027 |
| dnd-kit | Deferred until a real use appears | D-027 |
| API | Fastify + oRPC + Zod in one contract package | D-022 |
| Outbound HTTP | `ky` in `safeFetch` with an eight-second timeout, GET-only retries | D-022 |
| Database and storage | Neon Postgres 18, Drizzle, `node-postgres`, `uuidv7()` defaults, Cloudflare R2 | D-023 |
| Auth | Clerk behind a swappable adapter; internal `user.id` authoritative | D-024 |
| Billing | Three paid plans with monthly and annual billing and separate credit packs through Dodo, with a Postgres credit ledger | D-025 |
| Jobs and rate limits | In-process Mastra workflows with authoritative job and attempt records in Postgres. Upstash Redis holds rate limits, disposable progress and view counters. | D-026 |
| AI | Vercel AI SDK for model calls and customer-visible workflow streaming. Configurable model roles and built-in public web research. | D-026, D-033 |
| Stock photos | Pexels first; Unsplash only after production approval, with attribution and download tracking | D-033 |
| Generated images | Automatic stock or generated visuals when needed and a suitable upload is unavailable. Provider selection open. | D-033 |
| PPTX export | Browser PptxGenJS + JSZip | D-028 |
| PDF export | Gogonbutter for whole-deck PDF, with Typst eligible only when its PDF API is unreachable | D-029 |
| PNG export | One PNG rendered directly from the selected slide's HTML | D-008 |
| Email and observability | Brevo over HTTP, Sentry, hosted PostHog, optional Langfuse Cloud Hobby over HTTPS | D-031 |
| Testing | Vitest, Testing Library, fast-check, Playwright, PGlite and matching-version Postgres containers. Repo-wide Stryker runs locally. | D-023, D-032 |
| Quality gates | `pnpm check`, `pnpm knip`, `pnpm dup`, `pnpm deps:check`, dependency-cruiser, knip, ast-grep, jscpd, syncpack, gitleaks, OSV-Scanner, local Husky hooks with lint-staged and commitlint | D-032 |
| Slide stage | 1920 by 1080 as a runtime-config default | D-030 |
| Share links | Artifact-based URLs, one active grant per artifact and a guest viewer backed by published R2 snapshots. Opt-in view counters in Upstash flush to Postgres. | D-005, D-006, D-035 |

### A3. Export matrix

Phase one ships editable PPTX, whole-deck PDF, per-slide HTML-to-PNG, standalone HTML and a web share link with guest comments. D-008 tracks later artifact formats.

### A4. Strict rules that are adopted

- Every external boundary is parsed with Zod; no `any`, no inline lint suppression without a linked issue, no skipped tests.
- Every query over user data is owner-scoped and runs in a tenant context.
- Every outbound call has a timeout; retry only idempotent calls (D-022, AGENTS.md).
- The filesystem is not durable; generated files go to object storage.
- Prompt injection: **nothing is claimed**. We have not tested how many injection types the system can take.

## B. Open — evidence detail that has not been graded

These entries track open implementation choices and reference the decisions that constrain them.

### B3. Prompt injection

Q38 selects [Promptfoo](https://github.com/promptfoo/promptfoo) for controlled defensive regression evaluations of the Slides flow. On 2026-12-15 GitHub displayed 28.4k stars and 11,355 commits. The latest published release was [0.128.0 on 2026-12-13](https://github.com/promptfoo/promptfoo/releases/tag/0.128.0). These are maintenance observations. The testable application, dataset and results are pending.

### B6. Frontend detail

Gamma is the competitor benchmark for multilingual decks. Its API documentation lists [67 output values](https://developers.gamma.app/reference/output-language-accepted-values), including regional and style variants, with one language per generation. Gamma separately documents [right-to-left support](https://help.gamma.app/en/articles/11016519-does-gamma-support-right-to-left-languages) for Arabic, Persian, Hebrew and Urdu. Slides launch language coverage is a separate acceptance decision across editing, sharing and exports.

### B7. Backend detail

The launch default is one active deck-generation job per account. Jobs and retries of unfinished work use the configuration version recorded at job start. Autosave is versioned. Job payload shape, Upstash TTL, SSE cadence and heartbeat, stream limits and the autosave persistence strategy remain implementation choices. Public REST API and MCP access are deferred. [Jobs and progress](../.scratch/phase-11-slide-format-and-ai-workflow/decisions.md#d-026--job-execution-rate-limits-and-progress)

### B8. AI detail

Q43 approves the two configured model roles and shared instruction caching in D-033. Search and generated-image providers and models are pending comparison.

### B9. Ingestion detail

Phase one accepts the documented source file formats, screenshots and public URLs for deck generation. PDF ingestion uses the existing Xberg integration. Slide screenshot OCR runs in the owner's DocConv service, and the main app consumes its API response. See the [import spec](../.scratch/phase-10-sources-themes-and-brand-kits/spec.md#pdf-and-screenshot-ingestion) for verification of both handlers.

#### PowerPoint import design

The upload flow offers three intents: use the file as source material, save its theme, or import the slides as an editable deck. An editable import can also be saved as a reusable template. Theme and editable imports use the same PPTX parser. Microsoft documents how [PresentationML slides, layouts, masters and themes](https://learn.microsoft.com/en-us/office/open-xml/presentation/structure-of-a-presentationml-document) are related.

| Intent | Implementation design |
|---|---|
| Use as source material | Send the PPTX to Gogonbutter for native extraction. Use the recovered content to generate a new deck in the selected theme. |
| Save as a theme | Resolve theme, master and layout inheritance. Extract the font choices, color palette, backgrounds and candidate logos. Show a review screen for corrections and font substitutions, then save the approved assets and theme tokens for new decks. |
| Import as an editable deck | Read slides in presentation order, resolve layout and master inheritance, and map supported text, images, shapes and tables to editable elements in the D-017 restricted HTML model. Preserve frame dimensions, stacking and visual style. Share and export the result through the normal Slides pipeline. |

Use bounded archive and XML parsing, resolve internal part relationships, and keep remote relationships out of the importer. Use the original PPTX or a Gogonbutter reference PDF as the visual baseline. Fixtures should cover theme inheritance, missing fonts, editable text and tables, layout preservation and exported PPTX editability. Use visual replacements for unsupported objects where needed to preserve the layout. Keep the supported objects editable. Chart, SmartArt, animation and `.potx` coverage need a separate decision and evidence.

### B10. Typst fallback detail

Q45 allows Typst only during a Gogonbutter API outage. Gogonbutter's Markdown-to-PDF route uses Pandoc plus Typst for a separate conversion. The Slides fallback implementation and fidelity checks remain open. See D-029.

#### Deployed Gogonbutter API observed on 2026-12-15

| Capability | Public API evidence |
|---|---|
| Web and slide rendering | HTML or URL to PDF, PNG or JPG. HTML to PPTX produces one full-slide image per slide. Editable PPTX remains the browser export in D-028. |
| Office rendering | DOCX, XLSX, PPTX, ODT, ODS and ODP to PDF via LibreOffice. |
| Markup conversion | Markdown to PDF, DOCX, HTML or EPUB. The catalog also lists HTML to DOCX or Markdown, DOCX to HTML or Markdown, and EPUB to HTML or Markdown. |
| Native extraction | PDF, DOCX, XLSX, PPTX, HTML and EPUB to text, Markdown or JSON through Xberg, with route-specific engine selection in the format catalog. No OCR is advertised for native extraction. |
| Service operations | Documented async job polling/result downloads and callbacks, PDF merge/split/protect/watermark, scoped usage/stats, health and readiness. |

The public [format catalog](https://docconv-pl98.onrender.com/v1/formats) and [OpenAPI document](https://docconv-pl98.onrender.com/openapi.yaml) were reachable. No authenticated conversion, extraction, PDF utility, image fidelity or resource claim was verified in this inspection.

### B11. Sharing and billing detail

Guest URLs open the published revision at the requested page. Publishing updates is explicit, and access is governed by the artifact's share grant. [Artifact routes](../.scratch/phase-8-public-website-and-onboarding/spec.md#artifact-routes) · [Sharing spec](../.scratch/phase-13-exports-publishing-and-comments/spec.md#sharing-comments-and-analytics)

The credit ledger uses confirmed usage when available and the estimate when the fallback applies. The approved reservation (estimate plus margin) caps the charge. If a failed action's provider cost stays unknown through the configured deadline, release the reservation in full. For cancellations, charge only started steps, using reported usage where available and each step's estimate otherwise. [Settlement rules](../.scratch/phase-7-billing-and-credits/spec.md#estimates-holds-and-settlement)

### B12. Hosting detail

Q47 keeps the scheduled Render probe independent of Neon. Render documents [750 free instance-hours per workspace per month](https://render.com/docs/free), shared across its free services. D-023 records the [Neon Free compute budget](../.scratch/phase-3-database-and-storage/decisions.md#neon-free-compute-budget) and how to preserve it. Confirm the Render plan, workspace sharing, probe cadence and launch policy before deployment.

### B13. Verification and build order

The first implementation milestone is a paid Slides workflow in staging, from A2UI intake and live generation through editing, sharing and every launch export. The launch rehearsal includes a provider-approved test payment and the supported browser checks. [Verification rules](testing.md#public-launch-rehearsal)

## C. Corrections already applied

- “Pixel” was a mistaken name; stock photos are Pexels then Unsplash (D-033).
- The PDF converter is **Gogonbutter**, not Gotenberg (D-029).
- Typst is the secondary fallback, not the primary renderer (D-029).
- Mastra is adopted despite `techstack (5).md:200` saying it is not in the stack (D-033).
- The prompt-injection and ungraded-output claims were removed from the adopted section of this document and from D-033.

## D. Review of the supplied SaaS stack catalog

`finalstack.md` §1 describes a shared catalog with conditional tools. Its fixed core aligns with Slides on TypeScript/Node, pnpm/Turborepo, Astro, Vite/React, Fastify/oRPC/Zod, Neon/Drizzle/pg, Cloudflare/R2, Render, Upstash, Clerk and Dodo. Its runtime settings model, Mastra and Vercel AI SDK, and core quality tooling also align.

| Catalog section | Slides decision |
|---|---|
| §5 | Q49 keeps TanStack Router for Slides. |
| §§7, 12 | Q50 keeps the in-process runner with Postgres and Upstash and requires restart recovery checks. |
| §§3, 10 | Q51 selects Brevo for transactional email. |
| §12 | Q52 keeps Langfuse optional over HTTPS. Q54 selects Langfuse Cloud Hobby for launch. |
| §14 | Slides records local full repo-wide mutation testing in pull requests. [Quality gates](../.scratch/phase-1-monorepo-and-quality-baseline/decisions.md#consequences-3) |
| §18 | Q53 excludes GitHub star counts from dependency review. |

Exact adoption of `@upstash/ratelimit`, a separate API bundle, Treg/Monid, ClamAV and additional API/UI checks remains feature-specific. The catalog's generic PDF and media libraries do not define the Slides exporters.
