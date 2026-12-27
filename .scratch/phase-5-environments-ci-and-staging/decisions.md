# Phase 5 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## 34. Phase 5 environments, CI and staging skeleton

### Round 1 decisions

- **Q1–Q2.** Host the repository at the private `Neumaan/Lectern` GitHub repository. Initialize `main` from the first commit and promote Phases 1–4 in one pull request, as a one-time exception to the 400-line limit. [Branch and merge policy](../phase-1-monorepo-and-quality-baseline/spec.md#branch-and-merge-policy)
- **Q3.** Split the test suites between local runs and pull request CI. The exact split is open in round 2.
- **Q4.** Keep the staging API awake around the clock with a `/healthz` request every five minutes. The probe stays process-only, so Neon stays idle. The ping source and the Render hours budget are open in round 2. [Hosting](#d-021--main-process-hosting)
- **Q5–Q6.** Use the project owner's domain with separate hostnames for the public site, workspace, API and guest viewer. Astro serves both the public site and the guest hostname. [Page map](../phase-8-public-website-and-onboarding/spec.md#lectern-page-map)
- **Q7.** Place staging Neon and Render in Virginia. Choose the production region in Phase 15.
- **Q8.** Define and validate production configuration in Phase 5. Create production resources in Phase 15.
- **Q10.** Keep the hosted public settings copy in a private R2 bucket. The API holds the last valid copy in memory, uses conditional writes to reject older versions, and returns the typed unavailable error when it starts without a readable valid copy. An explicit one-time command initializes the copy and deploys never overwrite it. [Public settings delivery ADR](../../docs/adr/0010-public-settings-without-postgres.md)
- **Q11.** Require a secret operator header on `/readyz` and return 404 without it. Replace it with verified staff identity in Phase 6.
- **Q12.** Add the guest route in Phase 5, rendered on request, returning the unavailable state with `no-store`. Public pages stay static.
- **Q13.** Move the Upstash adapter and its live check to Phase 6 with the first rate-limited workflow. Phase 5 confirms account access.
- **Q14.** Adopt Infisical with development, staging and production environments. Production stays empty and routine CI receives no provider secrets.
- **Q15.** Keep the provider inventory and backup codes in a password manager with an offline copy of the codes. Rehearse by signing in to GitHub, Cloudflare, Render, Neon and Infisical from a clean browser with a backup MFA method and confirming the recovery email works. Record only the date and result in the repository. [Recovery rehearsal](../../docs/testing.md#recovery-rehearsal)

### Round 2 decisions

- **Q16–Q17.** Keep the private repository on GitHub Free with `stage` as default. Keep hooks, Actions and promotion PRs mandatory. Accept the temporary lack of server-enforced rulesets for Phase 5. Restore enforcement when the plan supports it.
- **Q18–Q20.** Run source quality, dependency checks, Knip, duplication, typecheck, build, Vitest, ast-grep, compatible PGlite tests, browser smoke, Workers tests and OpenAPI breaking-change checks locally and on PRs. Run Schemathesis on API changes and Postgres 18 on migration, database, tenant isolation, persistence, database dependency, configuration or relevant test infrastructure changes. Allow manual runs. Run both suites plus full browser regression, Lighthouse and accessibility locally and nightly at 02:00 Asia/Kolkata. Skip a nightly revision only after a successful run. Attach local full Stryker and diff coverage evidence to promotion PRs.
- **Q21–Q22.** The owner runs the converter separately. Scope staging capacity planning to the API. Use a Cloudflare Worker Cron Trigger every five minutes with a bounded timeout and sanitized failure logs. Access only `/healthz`.
- **Q23–Q24.** The owner decides whether to incur additional costs. Obtain explicit approval before upgrading a plan or accepting new charges. Use Clerk for staging access. The owner declined Cloudflare Access.
- **Q25–Q28.** Use `staging`, `app-staging`, `api-staging` and `share-staging` on the owner's domain. Allow explicit origins, keep cookies host-scoped and isolate guest sessions. Exclude staging from sitemaps and send `X-Robots-Tag: noindex, nofollow`. Cache fingerprinted assets for one year immutably, revalidate public HTML on deployment and default workspace HTML, guest errors, API responses and probes to `no-store`. Verify deployed headers and isolation.
- **Q29–Q33.** Separate environment from runtime profile. Run local development locally, CI with production-like behavior and staging with the production profile. Version Render and Wrangler configuration. Sync scoped secrets from Infisical without a startup dependency. Use persistent isolated Neon staging with synthetic data, pooled runtime connections where appropriate and direct migrations. Use separate private settings and tenant-object R2 buckets with independent credentials.
- **Q34–Q37.** Manually deploy a passing `stage` SHA. Serialize migrations under the migration role and record versions. Stop on migration failure. Automatically revert Cloudflare and Render when smoke fails due to the new release and a verified compatible predecessor exists. Otherwise stop promotion and retain evidence for review. Preserve additive migrations and published settings. Rehearse rollback and redeploy the candidate.
- **Q38–Q39.** Verify structured logs, request IDs, release identity, sanitized Sentry delivery, bounded k6 and passive ZAP checks in isolated staging. Phase 15 owns launch thresholds and incident routing.
- **Q40–Q42.** Require clean setup, build, CI, matching releases, HTTPS, routing, cache isolation, browser bootstrap, both readiness outcomes, tenant isolation, live Neon migrations, private R2 write/read/cleanup, settings initialization, restart recovery and stale-version rejection, graceful shutdown, rollback, redeployment and operator recovery. Observe at least 30 minutes of five-minute liveness probes after Neon suspends, verify inactivity in provider metrics and separately prove authorized readiness wakes it. Missing live evidence blocks completion.

### Round 3 decisions

- **Q43–Q44.** Phase 5 adds basic Clerk sign-in and session verification through `@acme/auth`. Protect the workspace and private API routes. Keep marketing, the guest unavailable page, public endpoints and `/healthz` public. Keep the operator secret on `/readyz` and deployed admin configuration disabled until Phase 6. Phase 6 owns customer accounts, tenant provisioning, recovery, preferences and full authorization.
- **Q45–Q46.** Limit staging registration to approved testers in a dedicated Clerk development instance. Keep local tests off the owner's main Clerk account. Provision production identity resources in Phase 15.
- **Q47.** The owner confirmed the four hostname labels in Q25. The base domain remains unspecified. Verify DNS and HTTPS before passing the staging gate.

### Round 4 decisions

- **Q48.** Use an approved Clerk fake for offline automated tests and a separate Clerk development instance for manual local integration checks. Hosted environments must reject test authentication. Verify real Clerk sessions in staging.
- **Q49–Q50.** Lectern owns the custom sign-in interface. Clerk handles email verification codes and Google sign-in through `@acme/auth`. Prove both methods in staging.
- **Q51.** Unauthorized visitors must see no private workspace content or internal destination details. Do not expose a requested destination through sign-in parameters, errors or page metadata.
- **Q52.** Removing a tester revokes existing sessions and blocks access and re-registration until the owner approves the tester again. Use Invite-only access in the dedicated Clerk instance. The owner creates approved tester users, bans removed testers and unbans them on reapproval. [Operator procedure](../../docs/testing.md#remove-or-reapprove-a-tester) · [Ticket 07](issues/07-google-and-removal.md)

### Round 5 decisions

- **Q53.** Redirect every signed-out workspace navigation, including unknown paths, to `/sign-in` without a return URL. Always open `/app` after successful sign-in.
- **Q54.** Show signed-in users the same generic 404 for inaccessible and missing resources. Private APIs return a generic 401 without a valid session and the same generic 404 for inaccessible and missing resources with a valid session. [Workspace routes](../phase-8-public-website-and-onboarding/spec.md#signed-in-workspace) · [Verification](../../docs/testing.md#test-environments-and-provider-boundaries)

### Open questions

- **Q55.** Open, and the owner must settle it before Phase 15 production. Does a 5xx smoke `status` finding count as caused by the release when that surface reports the candidate's identity with no `identity` finding and the other surfaces answer normally? Until then, every 5xx is ambiguous and stops promotion without a revert, as Q34–Q37 require for an unclear cause. [Ticket 17](issues/17-rollback.md) · [Rollback rehearsal](../../docs/testing.md#rollback-rehearsal)

## D-011 — Main app and converter are separate processes

- **Grade:** C — confirmed in grilling rounds 2 and 4
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §4 and §9
- **Status:** accepted

### Decision

There are two processes: the main application with its own 512 MB limit, and the converter with its own 512 MB limit. This documentation specifies the main application. No collaboration service is added.

### Consequences

The runtime limit is configurable so it can be raised later. Features that require a third process stay outside the scope. Hosted analytics and Cloudflare-hosted Astro and Vite frontends carry no application-process memory.

## D-021 — Main process hosting

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §13; D-011; D-016
- **Status:** accepted

### Decision

The main application is one Node.js 26 LTS service on Render with a 512 MB allocation, separate from the converter's 512 MB allocation. Static frontends and object storage are on Cloudflare. The app deployment uses those two process allocations. The existing converter's internal dependencies are documented separately in D-016.

The routine Render liveness ping is process-only and must leave Neon idle. Probe endpoint, cadence, workspace budget and the launch hosting plan are operational decisions. Any manual database readiness diagnostic is separate from the periodic ping.

### Consequences

The two-process rule in D-011 is preserved. Long-running work runs inside the main process (D-026). Azure Container Apps is not adopted.

## D-031 — Observability, email and LLM telemetry

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §13 and §19; D-015
- **Status:** accepted

### Decision

Transactional email uses the [Brevo HTTP API](https://developers.brevo.com/reference/send-transac-email) at `POST /v3/smtp/email`. Errors go to Sentry and product analytics to hosted PostHog.

Langfuse remains optional. When enabled at launch, use the [Langfuse Cloud Hobby plan](https://langfuse.com/pricing). The Slides server forwards selected Mastra spans over HTTPS with a configured endpoint and server-side project credentials. Use a compatible [Mastra exporter](https://mastra.ai/docs/observability/overview) or [Langfuse OTLP/HTTP endpoint](https://langfuse.com/faq/all/opentelemetry-logs-metrics-span-links). Measure trace units per run before setting production sampling.

### Consequences

Configure sampling, bounded buffering and timeouts so a telemetry outage does not block generation. Export timing, status and usage metadata by default. Raw prompts, uploaded content and generated text require a separately configured redaction policy. D-025 keeps the authoritative billing ledger in Postgres. The Langfuse server and its storage run outside the Slides and converter processes. Instrumentation and trace buffering in the Slides process still need measurement.

## D-036 — Provider budgets never exceed the process HTTP budget

- **Grade:** pending owner confirmation — decided by the orchestrator in the WS-4 config contract review
- **Evidence:** [ADR 0011](../../docs/adr/0011-config-contract-ownership.md); [config audit](config-audit.md)
- **Status:** applied in WS-4, awaiting owner confirmation

### Decision

For the providers a process calls, a provider deadline or attempt count must not exceed the matching process HTTP budget (`HTTP_DEADLINE_MS` or `HTTP_MAX_ATTEMPTS`). `parseOutboundEnv` in `@acme/config` takes the providers the process calls and throws `ProviderBudgetError`, naming both env vars, when one of their budgets exceeds the HTTP budget. The API names Clerk and R2, the staging secret sync names Render and Infisical, and the private-object exercise names R2. Each process refuses to start rather than quietly lowering the provider value. A provider the process does not call is not checked, so the API starts with `HTTP_MAX_ATTEMPTS=2` although Render and Infisical allow 3 attempts.

The release gate's GitHub reads are not a provider entry: they use the process HTTP budget itself, so there is nothing to compare. A provider entry would need `GITHUB_*` env vars, a prefix GitHub Actions reserves.

The keep-awake ping (`KEEP_AWAKE_*`) is exempt. Its Worker runs in its own process with no HTTP budget and makes a single attempt, so `parseOutboundEnv` does not accept it.

### Consequences

An operator who raises a provider budget must raise the HTTP budget of each process that calls that provider in the same change. Server packages still apply `narrowBudget` to each call, but with a validated configuration it never changes the provider value. Non-idempotent calls keep a single attempt whatever the configured budget allows.

## D-037 — Browser code reports fallbacks through `reportError`

- **Grade:** pending owner confirmation — decided by the orchestrator in the WS-1 web config contract review
- **Evidence:** `apps/web/src/workspace-screen.tsx`; [D-031](#d-031--observability-email-and-llm-telemetry)
- **Status:** applied in WS-1, awaiting owner confirmation

### Decision

When a workspace or sign-in page falls back to a default because a published read failed or missed the shell deadline, it reports the fallback with the browser's `reportError` and an `Error` that names the value and the reason. Browser code does not use `@acme/logger`. That package is built on pino for Node processes, and adding a browser logger would add a dependency.

### Consequences

A reported fallback reaches the page's `error` event and the developer console. It reaches Sentry only after the browser SDK is installed and listens to that event. Until then, a hosted page's fallbacks are visible only in the visitor's browser. Browser tests replace `reportError` with a recorder and assert each report.

## D-038 — The site builds with its settings snapshot and applies published settings after load

- **Grade:** pending owner confirmation — decided by the WS-2 site consumer branch
- **Evidence:** [ADR 0010](../../docs/adr/0010-public-settings-without-postgres.md); [ADR 0011](../../docs/adr/0011-config-contract-ownership.md); [config audit](config-audit.md) A9–A14
- **Status:** applied in WS-2, awaiting owner confirmation

### Decision

The public site renders every product value from the build's settings (`PRODUCT_SETTINGS_JSON`, or the defaults locally) through the config projections: `projectPublicContent`, `projectPublicLocalization` and `projectPublicBranding`. That covers the page titles and descriptions, the body copy, the page language and direction, the Starlight strings the copy owns (the 404 text, the skip link and the next and previous page links), the favicon and the product name. No template or frontmatter holds its own copy. After load, RuntimeHead reads the published settings once each and applies the product name, favicon, theme, copy, navigation, features and localization. This is progressive enhancement, as audit A14 proposed. A published change shows after one read, and the static HTML shows the build's values until a rebuild. RuntimeHead reports each failed read with the browser's `reportError` ([D-037](#d-037--browser-code-reports-fallbacks-through-reporterror)).

The guest unavailable page and the Worker's unrouted 404 read the published copy on each request through the API origin binding. The guest page also reads localization, so neither needs a rebuild to show published copy. Failed reads use the build's values and are reported with workerd's `reportError` ([D-037](#d-037--browser-code-reports-fallbacks-through-reporterror)). The public site formats titles with `copy.titleTemplate` at build time and again after settings load. The skip link and pagination labels also follow published settings. [Ticket 21](issues/21-site-runtime-copy.md)

### Consequences

Crawlers, link previews and visitors without JavaScript see the public site's build values. Rebuild the public site after publishing a change that must reach them. The docs loader adds the copy to its entry digest, so a rebuild with new copy never reuses cached titles. The favicon rule (an `.ico`, `.gif`, `.jpg`, `.jpeg`, `.png` or `.svg` file) is stricter than settings schema version 1 as first published, so a stored copy with a `.webp` or extensionless favicon would now fail validation. No real data is affected, because staging is not deployed yet, but such a copy would need a schema version bump or a migration.

## D-039 — Settings delivery retries only a refused conditional write

- **Grade:** pending owner confirmation — decided by the WS-3 implementer in the API config contract branch
- **Evidence:** [ADR 0010](../../docs/adr/0010-public-settings-without-postgres.md); [ADR 0011](../../docs/adr/0011-config-contract-ownership.md); [config audit](config-audit.md) B11; [D-036](#d-036--provider-budgets-never-exceed-the-process-http-budget)
- **Status:** applied in WS-3, awaiting owner confirmation

### Decision

Settings delivery to the public settings copy makes up to `SETTINGS_DELIVERY_MAX_ATTEMPTS` attempts (`limitsFor("settingsDelivery")`, 3 by default, bounded 1 to 10). Each attempt reads the copy, settles against it, and makes one conditional write (`If-Match` or `If-None-Match: *`). Delivery starts another attempt only when storage refuses that precondition. R2 refuses it with 412 (the ETag does not match), 404 (`If-Match` on a missing key) or 409 (a concurrent conditional write), and `@acme/storage` reads all three as `precondition_failed`. Each of them means nothing was written. A file copy refuses it when the ETag differs or the file already exists. A thrown error, such as a timeout with an unknown outcome, ends delivery as pending for repair and is never retried. A repeated attempt is idempotent because it re-reads first: a copy that already holds the same version and content settles as delivered, and a newer copy is never lowered.

In the worst case one publish, rollback or repair request makes `maxAttempts` attempts before it answers, each a read within the R2 budget and one conditional write. When every attempt is refused, the request answers pending delivery and logs `CONTENDED_COPY`.

These attempts are not HTTP retries and are not compared with `HTTP_MAX_ATTEMPTS`. Inside each attempt the R2 read retries within the R2 budget, and the conditional `PUT` keeps the single attempt that `safeFetch` gives every non-GET call.

### Consequences

`createPublicSettingsStore` takes the budget as a required argument, and `ApiOptions` accepts a durable copy only together with `settingsDelivery`, so no copy is configured with a literal attempt count. `loadApiStartup` reads it with the other startup budgets in one `parseOutboundEnv` call.

## D-040 — The UI kit's labels include every string it renders

- **Grade:** pending owner confirmation — decided in the WS-5 UI kit config contract branch
- **Evidence:** [config audit](config-audit.md) A21; [ADR 0011](../../docs/adr/0011-config-contract-ownership.md); `packages/ui/lib/**`
- **Status:** applied in WS-5, awaiting owner confirmation

### Decision

The audit listed about 20 UI kit labels, and WS-0 added 22 `uiLabels` keys for them. A sweep of `packages/ui/lib` found seventeen more strings that the kit renders or announces: the command search prompt, the command and combobox empty states, the carousel and slide role descriptions, the calendar navigation and month step names that react-day-picker announces in English, the mobile sidebar title, and eight templated labels. `uiLabels` gains `searchCommands`, `noCommands`, `noMatches`, `carousel`, `slide`, `calendarNavigation`, `previousMonth`, `nextMonth`, `sidebar`, `removeItem` (`{name}`), `messageFrom` (`{sender}`), `selectRow` (`{row}`), `pageOfTotal` (`{page}`, `{totalPages}`), `sliderThumb` (`{index}`), `labelledSliderThumb` (`{label}`, `{index}`), `otpDigit` (`{index}`) and `labelledOtpDigit` (`{label}`, `{index}`). The kit writes every number it fills into a label, such as a page or a digit position, with the configured locale's digits. A templated label must keep its tokens and add no others, as the sign-in templates do. The data table's filter placeholder reuses `filterRows`, so it reads "Filter rows" instead of "Filter rows...". A trace step's duration is formatted with `Intl.NumberFormat` in the millisecond unit, so it needs no label.

### Consequences

A published version can override any of the 39 labels. The OpenAPI baseline gains the seventeen fields. The `literal-ui-copy` guardrail (WS-7) can cover `packages/ui/lib/**` with no allow-list.

## D-041 — Workers deploy from generated `wrangler.jsonc`, named per environment

- **Grade:** pending owner confirmation — decided in the WS-6 deployment config branch
- **Evidence:** [config audit](config-audit.md) B2, B3; [ADR 0012](../../docs/adr/0012-cloudflare-deploy-config.md); [ticket 22](issues/22-site-worker-name.md); `tooling/staging/definitions.ts`; `packages/config/lib/worker-deployment.ts`
- **Status:** applied in WS-6, awaiting owner confirmation

### Decision

Each Cloudflare app's deploy configuration is a `wrangler.jsonc` that `tooling/staging/definitions.ts` generates from the staging declaration. This is the format that section 3 of the stack rules names. `apps/site/cloudflare.config.ts` stays the site's `cf` build input, because `@astrojs/cloudflare` builds the guest route through it. It is not a second deploy configuration: it takes the Worker name and compatibility date from `workerDeployment` in `@acme/config`, which reads the same declaration.

`workerDeployment(app, environment)` returns the declared staging name in staging. Every other environment gets that name with its `staging` segment replaced by the environment, such as `lectern-site-production`, `lectern-site-ci` and `lectern-site-local`, so no two environments deploy to one Worker. Phase 15 declares production. If it declares a production name, that name replaces the derived one. The test that staging and production names differ stays.

The workspace is a Worker too. `apps/web/worker.ts` runs the access check from `apps/web/workspace-guard.ts` in front of the asset binding. The Vite dev and preview servers run the same check through `workspace-access.ts`. The Worker reads `APP_ENVIRONMENT` from its committed vars, and `API_ORIGIN` and `RELEASE` from the deploy's `--var` flags. It reports a not-found fallback with workerd's `reportError`, as browser code does under [D-037](#d-037--browser-code-reports-fallbacks-through-reporterror), because `@acme/logger` is built on pino for Node.

### Consequences

A new Cloudflare app adds its entry to the staging declaration and to `definitions.ts`, and the deploy-config policy test fails until its env loader accepts every variable the definition declares. The workspace Worker needs no new dependency: Wrangler bundles `worker.ts` at deploy time, and its asset binding is typed locally. Nothing deploys it yet. Tickets 14 and 15 own the deploy job and the first live proof on workerd.
