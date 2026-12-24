# Final SaaS technology stack

## 1. Use only what the project needs

**This stack covers the tools available across my SaaS projects. Do not install or use every tool in every project. Use the fixed core stack and activate feature-specific tooling only when the project needs that capability.**

Astro, Vite/React, Fastify, and the selected hosting providers are fixed choices. Features such as AI, native apps, billing, media processing, rich-text editing, scheduling, and vector search are conditional.

**Web-only projects use no Rust.** Add Rust only when building a desktop or mobile app for that project. Those apps use React for the interface and Rust for application/native logic.

A text chat app does not need FFmpeg unless it actually processes audio/video. An app without AI does not need Mastra, AI SDK, embeddings, or AI tracing. Apply the same relevance rule to every feature-specific dependency and service.

## 2. Fixed core stack

| Responsibility | Technology | Use |
|---|---|---|
| Web/API language | TypeScript | Frontends, backend, jobs, and shared TypeScript contracts. |
| Backend runtime | Node.js | Fastify API and applicable server-side work. |
| Package manager | pnpm | Dependencies and workspaces. |
| Repository tasks | Turborepo | Monorepo task graph, builds, checks, and caching. |
| Marketing/public frontend | Astro | Public pages, marketing, and content. |
| Web application | Vite + React | Interactive application UI. |
| Backend framework | Fastify | API, authentication integration, webhooks, and job endpoints. |
| API contract | oRPC | Typed contracts and applicable OpenAPI HTTP endpoints. |
| Runtime validation | Zod | Request, configuration, and other boundary schemas. |
| Database | PostgreSQL on Neon | Relational application data. |
| ORM and migrations | Drizzle ORM + drizzle-kit | Queries, schemas, and reviewed migrations. |
| Database driver | node-postgres / `pg` | Connections and pooling from the Node backend. |
| Formatting | Oxfmt | Shared formatter configuration in `.oxfmtrc.json`. |
| Linting | Oxlint | Shared lint configuration in `.oxlintrc.json`; compatible type-aware tooling. |
| Request rate limiting | `@upstash/ratelimit` | Shared request-throttling engine behind `packages/rate-limit`, backed by Upstash Redis. |

Use supported, mutually compatible versions for each project. Pin selected versions and review updates. Framework, compiler, plugin, adapter, and runtime compatibility must be checked together; copy configuration for the versions actually installed.

Maintain a dedicated type-check command in addition to formatting and linting. Use the same declared configuration in local development, hooks, and CI. References: [Oxfmt configuration](https://oxc.rs/docs/guide/usage/formatter/config), [Oxlint configuration](https://oxc.rs/docs/guide/usage/linter/config), [type-aware linting](https://oxc.rs/docs/guide/usage/linter/type-aware).

## 3. Hosting and service choices

| Responsibility | Provider | Applicability |
|---|---|---|
| Backend hosting | Render | Fastify/Node backend. |
| Marketing and web hosting | Cloudflare Workers | Astro public frontend and Vite/React web frontend. |
| Database hosting | Neon | PostgreSQL. |
| Object storage | Cloudflare R2 | Files, uploads, media, documents, and generated assets when needed. |
| Redis | Upstash Redis | Required caching, distributed limits, or buffered counters. |
| Initial authentication | Clerk | Authentication for projects with accounts. |
| Payments/billing | Dodo Payments | Projects with payments, checkout, or subscriptions. |
| Initial application email | Brevo | Application email before the SES stage. |
| Later application email | Amazon SES | Only after the SaaS has paying users and this stage is enabled. |
| External API and tool access | Treg + Monid | Required external data, scraping, enrichment, search, or supported model/media APIs; activate only relevant capabilities. |
| Secrets management | Infisical | Team/environment secrets and applicable deployment synchronization. |
| Repository and CI | GitHub + GitHub Actions | Source, reviews, required checks, and delivery workflows. |
| Dependency updates | Dependabot | Reviewed dependency-update automation. |

Keep deployment configuration in the repository: `render.yaml` for Render and `wrangler.jsonc` for the applicable Cloudflare apps. Validate allowed origins, domains, environment separation, runtime support, and service limits for the actual deployment.

Provider quotas, prices, supported versions, and recovery guarantees must be checked when budgeting and deploying. Set project-specific usage alerts and budgets; do not encode changeable provider allowances as permanent architectural constants.

## 4. Whole-project config-driven and dynamic design

**Configuration is a project-wide process and architecture rule. Naming a directory or package `config` does not satisfy it.**

All changeable product behavior must resolve from a declared, validated configuration or authoritative runtime-data source. This includes applicable branding, domains, routes, navigation, themes, content, plans, prices, entitlements, quotas, permissions, feature availability, workflow policies, templates, provider identifiers, locales, currencies, and time-zone policy.

### Runtime business settings

Business settings such as plans, quotas, features, themes, and content are editable at runtime without rebuilding or redeploying the application. Deployment settings and secrets use controlled configuration.

1. Identify configurable behavior before implementing a feature.
2. Give every setting one authoritative owner and schema.
3. Expose typed, validated accessors; use validated environment schemas rather than scattered environment reads.
4. Make public pages, application UI, API enforcement, jobs, and integrations consume the same applicable policy.
5. Define permissions, validation, change history, consistency/versioning, and cache invalidation for runtime edits.
6. Test that changes propagate correctly and that UI behavior agrees with backend enforcement.
7. Enforce the rules with appropriate structural checks, import-boundary checks, schemas, and tests.

Keep secrets server-side. Public frontend variables are not secret storage. Core algorithms and security invariants remain reviewed code; configuration provides the declared inputs and policies that drive behavior.

Example configuration contract:

```text
packages/config/
  index.ts
  lib/
    site.ts        branding and public URLs
    routes.ts      URL helpers consistent with the router
    plans.ts       plan definitions and entitlements, when needed
    limits.ts      quotas and rate-limit policies
    features.ts    feature availability and rollout inputs
    policies.ts    configurable permissions and business policies
    workflows.ts   configurable workflow choices
    ui.ts          themes and navigation
    locales.ts     locale/currency/time-zone policy
    providers.ts   non-secret integration settings
```

This contract is the typed access surface; runtime-editable values come from their authoritative runtime store rather than being compiled into the frontend as fixed literals.

## 5. Frontend and UI tooling

| Tool | Responsibility | Use when |
|---|---|---|
| Tailwind CSS | Styling and design tokens | Styling the web UI; use the selected version's CSS configuration. |
| [shadcn/ui](https://ui.shadcn.com/docs/components) + Base UI (`@base-ui/react`) | Components and accessible primitives | Building relevant UI components. |
| [UI SDK](https://ui-sdk.dev/) (`@ui-sdk/core`, `@ui-sdk/react`) | Optional experimental headless behavior/agent-drivable UI layer | Experimenting alongside `shadcn/ui + Base UI` (Apache 2.0). |
| [shadcn/ui AI Elements](https://ui.shadcn.com/docs/ai-elements) | Agentic chat UI patterns (tool calls, reasoning, checkpoints, citations) | AI-enabled apps using Mastra + Vercel AI SDK (Apache 2.0). |
| `streamdown` | Streaming Markdown rendering for AI responses | AI apps rendering streamed Markdown/code blocks (Apache 2.0). |
| Lucide React / `lucide-react` | Icons | The UI needs iconography (single standard icon library across components). |
| `@fontsource` / `@fontsource-variable` | Self-hosted fonts | Consistent browser, HTML, and export rendering without external font requests (verify each font license). |
| Motion (`motion` / `motion/react`) | UI animations, layout/exit transitions, and gestures | App UI motion beyond simple CSS; honor `prefers-reduced-motion` (MIT core; Motion+ optional/paid). |
| React Router, data-router mode | Application routing and route error boundaries | The application has client routes. |
| TanStack Query | Client-side server state | Queries, caching, mutations, and invalidation are needed. |
| oRPC React Query utilities | Typed query integration | Connecting the selected API contract to TanStack Query. |
| Zustand + `zundo` | Lightweight client UI/editor state and snapshot undo/redo | Client-only state between TanStack Query and XState, or single-step AI revision undo (MIT). |
| React Compiler | React compilation optimization | Supported by the selected React/Vite toolchain. |
| `@rolldown/plugin-babel` | Compiler/build integration | Required by the selected compatible compiler integration. |
| XState / `xstate` / `@xstate/react` | Explicit state machines | A real branching or multi-step workflow needs one. |
| React Hook Form | Form state | Forms warrant dedicated state/validation handling. |
| TanStack Table | Tables | Sorting, filtering, selection, or other table behavior is needed. |
| TanStack Virtual (`@tanstack/react-virtual`) | List/table/feed virtualization | Large lists, logs, feeds, or strips need virtualized rendering (MIT). |
| Recharts | Charts | The product needs charts. |
| `react-moveable` | Drag, resize, rotate, group, and snap handles on HTML/CSS DOM | Modular HTML/CSS visual or slide editing (MIT). |
| `react-easy-crop` | Image cropping and focal-point repositioning | Interactive image crop/reposition UI is needed (MIT). |
| `@tanstack/hotkeys` *(or `react-hotkeys-hook`)* | Keyboard shortcuts and presenter controls | Editor shortcuts or keyboard navigation are needed; pick one per project (MIT). |
| `react-dropzone` | Drag-and-drop file upload UI | File uploads to Cloudflare R2 need a dropzone UI (MIT). |
| dnd-kit | Drag and drop | Reordering or editor interactions require it. |
| Tiptap | Rich-text editing | Users author structured rich content. |
| `react-day-picker` | Calendar date selection | A calendar date-picker UI is needed. |
| Astro content collections + MDX | File-based content | Content authoring fits this model. |
| `@astrojs/sitemap` | Sitemap generation | Public indexable routes need a sitemap. |
| Satori + resvg | Generated share images | Programmatic image layout and SVG-to-PNG rendering are needed. |
| `node-qrcode` | QR generation | QR codes are a product feature. |

Define project-specific colors, fonts, light/dark mode mappings, WCAG contrast sign-offs, spacing, elevation, motion, cell/surface tokens, and RTL rules using the [`design.md`](../../design.md) template, with runtime-editable values flowing through `packages/config/lib/ui.ts`.

Standardize on `lucide-react` across copied `shadcn/ui` components rather than mixing icon libraries. Use CSS logical properties / Tailwind logical utilities (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `text-start`, `text-end`) so layouts remain RTL-ready. Use dynamic viewport units (`dvh`) and safe-area insets (`env(safe-area-inset-*)`) for mobile-safe application shells.

Keep public pages HTML-first and add interactive islands where needed. Apply the intended indexing policy to private application routes. Astro's filesystem router owns route files; shared URL helpers and content-generated paths must agree with it. Invalidate affected server-state queries after mutations.

## 6. Desktop and mobile apps: only when required

The catalog covers desktop and mobile apps. Build an app only when the project requires that surface; web-only projects do not add a Rust toolchain, native package, bridge, or native build pipeline.

- React provides the app interface; Rust provides application/native logic.
- Reuse suitable React components, design tokens, configuration contracts, and API behavior across web and app surfaces.
- Preserve the TypeScript/Fastify backend and existing hosting choices.
- Choose platform targets, permissions, offline behavior, packaging, distribution, and update requirements for the actual app.
- If Rust calls the backend, use a validated cross-language HTTP contract/client. TypeScript inference alone does not provide Rust types or serialization compatibility.
- Test native behavior and supported platforms in addition to shared UI/browser behavior.

## 7. Backend, APIs, and background jobs

| Tool | Responsibility | Applicability |
|---|---|---|
| pino | Structured logs and request correlation | Fastify/backend logging. |
| ky | Bounded outbound HTTP | Third-party HTTP calls and shared error handling. |
| `fastify-raw-body` | Original webhook request bytes | Required by a provider's verification protocol. |
| Inngest | General background jobs | Email delivery, reminders, reconciliation, retries, and other required non-AI work. |
| cheerio | HTML parsing | Permitted metadata extraction or HTML processing. |
| nanoid | Short public IDs | Short non-secret identifiers are needed. |
| esbuild | API production bundling | Building the Node API bundle. |

Use oRPC/Zod at API boundaries and applicable OpenAPI endpoints for cross-language HTTP consumers and schema-based testing. Validate runtime input; TypeScript brands do not replace parsing.

Use bounded timeouts and deliberate retry rules. Retry writes only when their semantics and idempotency make replay safe. Keep shared application errors and database-to-API error mappings behind a consistent boundary, such as `AppError`, `assertFound`, `safeTry`, and `safeFetch`.

Fastify integrates Clerk verification, the API contract, applicable webhooks, and required job endpoints. Validate request sizes and all effective parser/adapter limits. References: [oRPC Fastify integration](https://orpc.dev/docs/adapters/fastify), [Zod integration](https://orpc.dev/docs/integrations/zod).

Mastra owns AI workflows. Inngest owns general background work. When one invokes the other, define the scheduling, retry, idempotency, and failure boundary so each workflow has one owner.

## 8. Database and application identity

- The API owns database connections and the shared query layer. Public/edge frontends call the API.
- Use Drizzle with `pg` pooling for the persistent Node backend and drizzle-kit for reviewed migrations. Reference: [Drizzle PostgreSQL integration](https://orm.drizzle.team/docs/get-started-postgresql).
- Use matching production/local database majors and required extensions. Run the official PostgreSQL image with Docker for relevant local and CI integration work.
- Use database constraints for expressible invariants: foreign keys, checks, uniqueness, and applicable partial indexes. Use appropriate transactions for related writes.
- Scope owned data reads and writes to the authenticated application user or tenant.
- Use generated, reviewed migrations and a migration runner for shared environments. Validate migration ordering and recovery behavior.
- Use stable internal UUIDv7 identities where supported by the selected Postgres version, preferably database defaults. Public short IDs use their own length/collision policy and unique constraints.
- Keep connection limits, timeouts, reconnection behavior, backups, and recovery objectives aligned with the selected deployment. Avoid needless database wake-ups and polling.

### Identity remains stable across auth providers

Business records reference internal application user IDs. External authentication identities map to those IDs through the provider/issuer and provider user ID, with appropriate indexes and uniqueness.

Authenticate the external identity and resolve the internal application identity server-side. When a later auth migration occurs, map the new provider identity to the existing application user. Process applicable verified identity events idempotently and account for delayed, duplicated, or out-of-order delivery. Reference: [Clerk data synchronization](https://clerk.com/docs/guides/development/webhooks/syncing).

Use PostgreSQL full-text search where it meets text-search requirements. Add pgvector only for actual vector retrieval/embedding search.

## 9. Authentication and security

### Authentication stages

**Clerk is the initial authentication provider.** Use its supported frontend/backend integrations for the actual application origins and environments. Reference: [Clerk Fastify integration](https://clerk.com/docs/fastify/getting-started/quickstart).

**Better Auth is a later migration**, considered only after the SaaS is earning, has enough users, and the owner explicitly decides to move. Keep the stable application identity mapping. Validate account data, credentials, sessions, and provider-specific migration behavior before cutover. Use the compatible Drizzle integration when adopting Better Auth; select the actual adapter package/API for the versions installed.

### Security tooling

| Tool / built-in | Responsibility | Use when |
|---|---|---|
| Node `node:crypto` | Secure randomness and cryptographic primitives | Security-sensitive random values and supported signing/verification operations. |
| `crypto.randomBytes()` / `crypto.randomInt()` | Secure random generation | Randomness affects security. |
| `crypto.timingSafeEqual()` | Appropriate constant-time buffer comparison | Required by the verified signature protocol; validate encoding/length. |
| Infisical | Secrets management | Managing applicable team/deployment secrets. |
| DOMPurify | HTML sanitization | Rendering untrusted HTML. |
| Upstash Redis + `@upstash/ratelimit` | Shared distributed request-rate limiting | Applicable endpoints/operations use `packages/rate-limit` and validated configuration. |
| ClamAV | Upload malware scanning | The upload threat model requires it. |
| Google Safe Browsing API + open blocklists | Link threat checks | Link safety is part of the product. |

Use established implementations for authentication, payment processing, databases, cryptographic primitives, random generation, and regex engines. Validate environment variables and input boundaries, enforce least-privilege credentials, and separate development/staging/production data and secrets.

Verify provider webhooks using the provider's supported protocol over the required original content. Apply size limits, verify before processing, deduplicate by event identity, and make side effects retry-safe.

When fetching user-controlled URLs, use one audited `fetchUserUrl` boundary with permitted schemes/ports, DNS/address validation, checked-address connection binding, redirect revalidation, credential isolation, and bounded time/size. Cover IPv4/IPv6 and rebinding behavior. HTML parsing and ordinary API HTTP clients do not replace this boundary.

Use controlled, bounded regex patterns, simple matching where sufficient, Zod format validation, and WHATWG `URL` parsing. Bound untrusted input lengths and keep untrusted patterns out of uncontrolled regex execution.

## 10. Email, billing, and external integrations

| Tool / provider | Responsibility | Use when |
|---|---|---|
| Brevo | Initial application email | Transactional or applicable consent-based marketing email is needed. |
| Amazon SES | Later email delivery | There are paying users and the SES stage is enabled. |
| React Email | Email templates | Responsive code-based email templates are needed. |
| Dodo Payments + supported official SDK | Billing/checkout/subscriptions | The product accepts payments or bills customers. |
| Google OAuth | Google identity/integration | An enabled login or integration needs it. |
| Google Calendar API + `googleapis` | Calendar integration | Calendar sync, scheduling, or meeting creation is a feature. |
| Google Meet through supported Google APIs | Meeting links | Integrated meeting creation is required. |
| Meta WhatsApp Cloud API | WhatsApp integration | Approved WhatsApp messaging is a product feature. |
| Meta Instagram API | Instagram integration | Approved Instagram integration is a product feature. |
| MSG91 | SMS | The project needs this provider's supported messaging capabilities. |
| Twilio + applicable official clients | SMS/provider integration | The project needs this provider's supported capabilities. |

Authentication emails and application/marketing emails are separate responsibilities. Apply consent, suppression, channel policies, quotas, templates, and relevant unsubscribe handling through a shared messaging boundary.

When enabling SES, complete applicable identity/domain verification, production access, and quota checks. Reference: [SES production access](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html).

Verified billing events update stored billing state and entitlements idempotently; reconciliation has a defined schedule and failure policy. Subscription billing, marketplace payouts, and tax responsibilities must be designed for the actual business model without assuming they are the same capability.

Use supported official SDKs where appropriate. Put provider-specific behavior behind useful adapters and validate OAuth scopes, token lifecycle, approvals, and webhook handling for each enabled integration.

### External API and agent-tool platforms

**Treg and Monid are selected platforms for relevant external API capabilities.** Choose the platform/endpoint per feature from supported inputs, output quality, reliability, latency, current cost, and usage rights. Their overlapping catalogs do not require calling both for the same task.

| Platform | Role | Product API access |
|---|---|---|
| [Treg](https://treg.to/) | External data and tool gateway, including search/SEO, scraping, social data, enrichment, and supported generative-media capabilities. | Discover/inspect catalog endpoints, then call the selected endpoint through its gateway. REST base: `https://treg.to`; authenticate using `X-Treg-Token`. [API reference](https://treg.to/docs). |
| [Monid](https://monid.ai/) | External tool/data catalog with discovery, endpoint inspection, metered execution, and asynchronous run tracking. | REST base: `https://api.monid.ai`; authenticate with `Authorization: Bearer`. Inspect the endpoint schema before invoking `POST /v1/run`. [API setup](https://monid.ai/docs/guide/quickstart-api), [run reference](https://monid.ai/docs/api-reference/runs/start-an-endpoint-run). |

Integration rules:

- Product features call these platforms from the Fastify/backend boundary. Keep gateway credentials in server-side secret configuration. Expose scoped, validated tool functions to Mastra where AI needs these capabilities; Mastra remains the main AI framework alongside Vercel AI SDK.
- Declare capability-to-platform/endpoint mappings, enabled endpoints, timeouts, usage policy, and budgets through the project's config-driven process. Validate input and provider output against the feature's contract; gateway access does not make different provider schemas interchangeable.
- Enable only required capabilities. Use a curated endpoint allowlist for predictable feature behavior; allow dynamic discovery only within the product's declared access and spend policy.
- Read the current endpoint schema and pricing model before use. Meter actual usage by job and application user/tenant; retain platform call/run IDs for reconciliation. Use supported idempotency controls when replaying an ambiguous request.
- Follow asynchronous task state through a supported run-status or verified callback path. Reconcile in-progress work before retrying or switching platforms so a lost response does not launch duplicate billable work.
- Treat platform HTTP status, task state, provider outcome, and billed cost as separate fields. Monid documents HTTP 200 with `BLOCKED` and notes that `maxCost` bounds the estimate rather than all final metered charges. Apply usage limits and appropriate workspace/run controls to the actual requirement. [Execution semantics](https://monid.ai/docs/api-reference/runs/start-an-endpoint-run).
- Use server-to-server integration for internal product features. For user-owned connected accounts or user-facing tool access, apply the platform's appropriate OAuth/tenant/proxy model and backend authorization. [Monid integration models](https://monid.ai/docs/integrations/overview), [Treg managed end-user access](https://treg.to/llms.txt).
- MCP and CLI integrations are available for suitable agent/development workflows; they are not required for every product HTTP integration. Verify exact endpoint terms and hosted-service costs for selected capabilities.

## 11. Files, media, and generated assets

| Tool | Responsibility | Use when |
|---|---|---|
| Cloudflare R2 | Object storage | Persistent uploaded/generated files exist. |
| sharp | Image transforms | Resize, conversion, or other image processing is required. |
| ClamAV | Malware scans | Relevant uploaded content needs scanning. |
| `@react-pdf/renderer` | PDF generation | Invoices, reports, or downloadable PDFs are features. |
| Satori + resvg | Generated share images | Programmatic layout and PNG output are required. |
| FFmpeg | Audio/video processing | Transcoding, extraction, or other media-processing work is required. |

Choose bounded inputs, appropriate processing resources, failure handling, and storage lifecycle for each workflow. Simple file hosting or video playback does not automatically activate processing tools.

## 12. AI and observability

| Tool | Responsibility | Use when |
|---|---|---|
| Mastra | Main AI framework | The project has AI agents, tools, memory, or workflows. |
| Vercel AI SDK | Companion AI application/UI integration | The AI feature needs applicable providers, transports, chat UI state, or streaming. |
| `@mastra/ai-sdk`, `ai`, `@ai-sdk/react` | Mastra/AI SDK bridge and UI integration | Required by the selected compatible integration. |
| `shadcn/ui AI Elements` + `streamdown` | AI UI patterns and streaming Markdown | Chat, tool calls, reasoning, checkpoints, citations, and streamed Markdown (see Section 5). |
| Project-owned `AiService` boundary | Application AI operations | A stable application boundary is useful. |
| Mastra datasets, experiments, and scorers | AI behavior evaluations | AI quality/regression checks are required. |
| Langfuse + compatible Mastra exporter | Primary shared AI tracing and review | Production AI features, from their first release; Mastra provides runtime instrumentation. |
| pgvector | Vector retrieval | Embeddings and similarity search are required. |
| Sentry | Application error/performance triage | Relevant frontend/backend operational visibility. |
| PostHog | Product analytics and feature flags | Product measurement and rollout; overlapping telemetry features require a concrete need. |
| pino | Structured backend logging API | Backend logs and correlation with the execution trail. |

**Mastra is primary and is used alongside Vercel AI SDK for AI-enabled projects.** Mastra owns the AI workflows; Inngest owns general background jobs. Match bridge/package versions and streaming protocols. Reference: [Mastra AI SDK integration](https://mastra.ai/integrations/agentic-ui/ai-sdk-ui).

After launch, measure real-user UI performance. Evaluate existing observability coverage before adding a second equivalent collection pipeline. Keep logs, errors, product metrics, AI traces, and user-experience metrics as distinct responsibilities.

### AI tracing and operational ownership

Langfuse is the primary shared destination for AI trace review. Mastra supplies runtime visibility for applicable agents, workflow steps, model interactions, and tool calls. Use the compatible Mastra/Langfuse exporter and validate actual token/cost coverage for the model providers in use. References: [Mastra observability](https://mastra.ai/docs/observability/overview), [Langfuse integration](https://mastra.ai/integrations/observability/langfuse).

Sentry owns application errors and performance triage. Pino is the structured logging interface; an enabled log destination receives those records. PostHog owns product analytics and feature flags. Enable overlapping AI tracing, error capture, or replay features only where they serve a concrete requirement. Configure one instrumentation owner per operation and check SDK/exporter compatibility to avoid duplicate records. References: [Sentry Mastra integration](https://docs.sentry.io/platforms/javascript/guides/mastra/), [Sentry AI SDK integration](https://docs.sentry.io/platforms/javascript/guides/node/configuration/integrations/vercelai/).

### Connected execution trail

Use stable execution identifiers and supported context propagation to connect frontend activity, Fastify requests, Mastra runs, model/tool calls, database work, and background-job handoffs. Correlate relevant user/tenant, job, external call/run, and deployment identifiers without treating a display correlation ID as authorization.

Use integration APIs appropriate to the actual installed versions. Validate trace parentage across asynchronous jobs, retries, streaming responses, cancellation, and external tools. A connected execution must remain understandable across its operational and AI review destinations.

### Production telemetry content

Capture safe operational metadata by default: identifiers, timing, outcome/error category, model/provider identifiers, usage counts, costs where available, and relevant configuration/version identifiers.

Prompt text, generated responses, retrieved documents, and tool arguments/results require explicit project/environment configuration and redaction before export. Keep credentials and sensitive fields out of every enabled signal, including logs, spans, events, errors, and replay. Masking one destination does not sanitize the others. Reference: [Sentry sensitive-data controls](https://docs.sentry.io/platforms/javascript/guides/react/data-management/sensitive-data/).

### Execution limits and usage enforcement

Enforce the relevant controls independently through validated user/team/plan policy:

- Request rates and permitted bursts.
- Simultaneous expensive jobs/model calls.
- Input/output token and tool-call limits, including agent-loop termination.
- Deadlines, cancellation, and bounded retries.
- Monetary usage budgets, including model usage and paid Treg/Monid calls.

Check applicable authorization and limits before starting work, track in-progress work, and reconcile actual usage afterward. Request throttling is distinct from concurrency control and billable-usage accounting. Keep durable paid-usage records appropriate to the business model rather than relying only on expiring rate-limit counters. Observability reports inform enforcement but do not replace it.

### AI release checks

Require deterministic checks for valid output/schema, authorized tool use, cancellation/timeouts, and retry-safe side effects. Cover malformed arguments, mid-stream failures, client disconnects, loop exhaustion, duplicate delivery, and exhausted limits where applicable. Verify that sensitive fixtures do not reach exporters.

Use project-defined quality evaluations alongside those correctness checks. Keep evaluation sampling and spending bounded, track the relevant prompt/model/configuration versions, and use reproducible cases. Reference: [Mastra evaluations](https://mastra.ai/docs/evals/overview).

## 13. Dates, locales, and text

| Tool / built-in | Responsibility |
|---|---|
| `Intl.NumberFormat` | Locale-aware currency and number formatting. |
| `Intl.DateTimeFormat` | Date/time display with explicit IANA time zones. |
| `Intl.DisplayNames` | Locale-aware display names. |
| `Intl` segmentation, plurals, and lists | Applicable language-sensitive text operations. |
| date-fns | Date arithmetic and relative dates when needed. |
| WHATWG `URL` | Structured URL parsing. |

Resolve supported languages, locales, currencies, and time-zone policy from project configuration. Formatting and message translation are separate responsibilities.

## 14. Testing and code guardrails

Apply checks to the relevant code and capabilities. Required checks must run in CI; local hooks provide earlier feedback. Select meaningful assertions and configure expensive checks on an appropriate cadence.

| Tool / mechanism | Responsibility |
|---|---|
| Oxfmt | Formatting checks from `.oxfmtrc.json`. |
| Oxlint + compatible type-aware backend | Linting and semantic rules from `.oxlintrc.json`. |
| TypeScript compiler/type-check command | Type correctness independent of linting. |
| dependency-cruiser | Import boundaries, private internals, dependency direction, and cycles. |
| Knip | Unused files, exports, and dependencies with correct framework/workspace entry points. |
| ast-grep | Precisely defined structural policies, including configuration/environment access boundaries. |
| jscpd | Duplicate-code detection with deliberate thresholds/exclusions. |
| syncpack | Workspace dependency-version consistency. |
| Husky | Local Git hooks. |
| lint-staged | Relevant staged-file checks. |
| commitlint | Declared commit-message convention. |
| gitleaks | Secret scanning in relevant local/CI workflows. |
| OSV-Scanner | Dependency-vulnerability checks. |
| Vitest | Unit and integration behavior. |
| Testing Library | Component behavior from a user's perspective. |
| fast-check | Property/invariant testing with generated inputs. |
| Playwright | Browser journeys, sessions, interaction, visual, and responsive checks. |
| Schemathesis | Generated schema-driven API testing against the actual HTTP contract. |
| Stryker | Targeted mutation testing. |
| Docker + PostgreSQL | Real database constraints, queries, migrations, transactions, and concurrency. |
| Provider sandboxes/test modes | Applicable integration/payment behavior. |
| `@cloudflare/vitest-plugin` | Relevant Workers runtime/binding integration tests. |
| oasdiff | OpenAPI breaking-change checks against an appropriate baseline. |
| Grafana k6 | Load, latency, throughput, error-rate, and relevant concurrency scenarios. |
| actionlint | GitHub Actions workflow validity. |
| zizmor | GitHub Actions security configuration. |
| MSW | Controlled browser/Node network responses and failure paths. |
| ZAP | Applicable runtime/API security scanning against isolated test targets. |
| Mastra evaluation tools | AI behavior regression checks plus deterministic tool/policy assertions. |

Schemathesis consumes a usable schema such as OpenAPI and an accessible test API. Configure identities and stateful scenarios deliberately; default checks do not prove tenant isolation. Run data-mutating tests against disposable/local/staging resources. Reference: [Schemathesis documentation](https://schemathesis.readthedocs.io/en/stable/).

Match Workers integration and Vitest versions; configure cleanup/isolation according to the actual runtime integration. Reference: [Cloudflare Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/).

Relevant tests cover owner/tenant authorization, webhook replay/idempotency, timeouts and partial failures, ambiguous-write retries, migration behavior, config changes, and streaming cancellation/reconnection. Use the existing tools where they fit instead of adding a package per test case.

## 15. UI quality tooling and required gates

**Applicable Lighthouse CI, axe, and Playwright visual/responsive checks gate affected UI changes.** Use project-defined budgets, representative routes/states, and approved screenshot baselines.

| Tool / mechanism | Responsibility | Applicability |
|---|---|---|
| Lighthouse | Lab performance, accessibility, SEO, and best-practice audits | Representative public/application pages. |
| Lighthouse CI / `@lhci/cli` | Repeatable audit collection, assertions, budgets, and reports | Applicable UI change gates. |
| Playwright screenshots | Visual regression | Important page and interaction states with stable test environments. |
| Playwright browser projects and emulation | Responsive/browser behavior | Supported widths, browsers, input modes, and applicable preferences. |
| axe-core through `@axe-core/playwright` | Automated accessibility rules | Actual pages and interaction states, alongside manual keyboard/focus checks. |
| Storybook / `@storybook/react-vite` | Shared React component states and documentation | Maintaining shared React components. |
| Storybook `play` + `@storybook/addon-vitest` | Component interaction checks | Shared-component Storybook workflow. |
| `@storybook/addon-a11y` | Component accessibility | Shared-component Storybook workflow. |
| Chrome DevTools Performance | Runtime rendering/interaction diagnosis | Investigating long tasks, rendering, animation, and responsiveness. |
| `rollup-plugin-visualizer` | Built bundle composition | Finding costly imports/dependencies with compatible build tooling. |
| Existing observability + `web-vitals` when needed | Real-user performance | After launch; add instrumentation only for a measurement gap. |

Lighthouse lab reports and real-user performance data are complementary. Automated accessibility checks cover part of the requirement; assess keyboard, focus, screen-reader behavior, and relevant user needs as applicable. References: [Lighthouse](https://developer.chrome.com/docs/lighthouse/overview/), [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci/blob/main/docs/configuration.md), [Web Vitals](https://web.dev/articles/vitals), [Playwright accessibility](https://playwright.dev/docs/accessibility-testing).

Cover applicable loading/error/empty/success states, dialogs, validation, overflow, light/dark themes, WCAG contrast targets from [`design.md`](../../design.md), locale/text length, RTL direction where enabled, `prefers-reduced-motion`, feature configuration, responsive layouts, and supported user preferences. Keep screenshots deterministic and intentional changes reviewable. Define budgets and tolerances in versioned configuration rather than imposing one score on every route/project.

Storybook complements page/API integration tests. Reference: [Storybook React/Vite](https://storybook.js.org/docs/get-started/frameworks/react-vite).

## 16. Caching, content, and runtime operations

- Cache suitable public responses with explicit keys, TTLs, deployment/version handling, and invalidation when underlying published data changes.
- Verify Cloudflare actually caches the intended dynamic responses and that purge scope matches the required deployment behavior.
- Keep private/personalized responses isolated from public caches.
- If the product has draft/publish behavior, separate draft state from published data and define autosave, recovery, and conflict handling for that product.
- Generated images/documents can be produced by the appropriate backend process, stored in R2, and served with the required cache/lifecycle policy.
- Buffered counters require explicit freshness and tolerated-loss limits; choose flush timing from the actual requirement.
- Cached pages need an intentional analytics method if page-view measurement is required.
- Keep liveness checks distinct from database readiness and avoid accidental database wake-ups.
- Test cold starts, connection recovery, request/CPU/memory budgets, and user-facing latency under the selected service plans.

## 17. Repository and package structure

```text
project/
  apps/
    marketing/       Astro on Cloudflare
    web/             Vite + React on Cloudflare
    api/             Fastify + Node.js on Render
    native/          React + Rust, only when an app is required
  packages/
    config/          typed config contract and runtime-setting access
    api-contract/    oRPC + Zod contracts
    db/              Drizzle + pg, schemas and migrations
    auth/            Clerk integration
    ui/              shared UI and component workflow
    email/           templates and applicable email integration
    rate-limit/      @upstash/ratelimit integration and shared enforcement
    security/        applicable security boundaries
    errors/          shared application error vocabulary
    example/         new-package template when useful
  pnpm-workspace.yaml
  turbo.json
  render.yaml
```

Create feature packages and the native app directory only when needed. Keep public entry points at package roots, implementation under `lib/`, tests under `tests/`, and enforce private internals through dependency boundaries.

`packages/rate-limit` uses `@upstash/ratelimit` as the shared request-throttling engine, with counters in Upstash Redis and the Fastify integration exposed through this package. Rate-limit policy values come from validated configuration. Relevant callers use this package rather than duplicating rate-limit implementations across routes or feature packages. Redis credentials remain server-side. Reference: [Upstash rate-limiting SDK](https://upstash.com/docs/redis/sdks/ratelimit-ts/overview).

Request-rate enforcement is separate from concurrent-job limits and durable monetary/token usage accounting. Configure the appropriate identifiers, algorithm, and timeout/error policy for each enabled operation; do not assume SDK defaults establish the product's desired outage behavior.

Internal TypeScript packages can export source to compatible consumers; validate bundlers, tests, and production packaging together. The Node API uses its production build. Rust integration consumes a compatible API/shared-data boundary rather than importing TypeScript source directly.

## 18. Dependency and service adoption rules

- Evaluate maintenance, security, documentation, suitability, and compatibility. There is no minimum GitHub-star requirement.
- Use appropriate built-ins, established libraries, and supported official SDKs before custom implementations. Build product-specific behavior and documented gaps where needed.
- Verify the exact package/version/component license and applicable hosted/commercial terms before adoption. SDK, server, extension, data, and hosted-service rights can differ.
- Commercial hosted services and tools with additional license obligations are eligible for individual review. A service's inclusion does not label every component open source or grant unrestricted rights.
- Record only the selected tools and applicable requirements in each project's stack. Use this catalog to choose the relevant subset and keep the fixed architecture decisions intact.
