# Config-driven design audit — Slides (`stage`, 5e316f6)

Read-only audit against section 4 ("Whole-project config-driven and dynamic design") of the stack rules, with sections 3 (`render.yaml` / `wrangler.jsonc`), 13 (locales) and 17 (package layout). Inputs read: `packages/config/**`, `config/ast-grep/rules/*`, `.dependency-cruiser.cjs` rule names, `AGENTS.md`, ADR 0002 and 0010, `GLOSSARY.md`. Swept `apps/*/src`, `apps/web/*.ts|*.html`, `apps/site/**`, `packages/*/lib`, `tooling/**`. Tests, e2e files, stories and fixtures were skipped. No repo file was changed.

## What the contract already owns

| Concern | Owner today | Runtime-editable? |
|---|---|---|
| App name, artifact types | `lib/settings.ts` `productSettingsSchema`, `defaults/product.json` | Yes: published settings version → durable public copy (ADR 0010) |
| Theme tokens | `lib/ui.ts`, `defaults/authorship.json` | Yes (`theme` overrides, gated by `features.themeSync`) |
| Navigation + copy (site + workspace shell) | `lib/content.ts`, `defaults/content.json` | Yes (`navigation`, `copy` overrides) |
| Feature flags | `lib/features.ts`, `defaults/features.json` | Yes |
| Locale, direction, currency, time zone | `lib/locales.ts`, `defaults/localization.json` | Yes |
| Routes | `lib/routes.ts` (`APP_ROUTES`, `GOOGLE_SIGN_IN_CALLBACK_PATH`) | No, code (fine for routes) |
| Limits (DB, HTTP, storage) | `lib/limits.ts`, `defaults/limits.json` | **No.** Static defaults. Only the DB keys can be overridden, through env in `packages/db/lib/settings.ts`. Nothing reads the `http*`, `temporaryCopyTtlMs` or `maxSignedUrlLifetimeMs` keys. |
| Deployment env | `lib/settings.ts` `parseApiEnv` / `parseSiteEnv` / `parseWebEnv`, `lib/deployment-settings.ts` | Env (correct for category b) |

Section 17 lists modules the contract does not have yet: `site.ts`, `plans.ts`, `policies.ts`, `workflows.ts`, `providers.ts`. Only `providers.ts` (Clerk API base URL and per-provider budgets) and possibly `policies.ts` (entitlement policy, A16) are needed by code that exists today.

Existing guardrails that help:
- `config/ast-grep/rules/env.yml` (`scattered-environment`) already keeps env reads in the env modules. Category (b) reads are centralised.
- `http.yml` (`raw-outbound-http`) makes `safeFetch` the single choke point. That is where a budget rule can hook in.
- depcruise `private-package-entry*` already stops anything outside `packages/config` from importing `defaults/*.json` directly.
- No rule catches category (a): literal copy, locales, route literals, per-call budgets or duplicate constants.

Categories: **(a)** changeable product behaviour, to move into the config contract and runtime settings. **(b)** deployment or operational setting, to move into validated env or deploy config. **(c)** legitimate code constant.
Effort: **S** = under 1 h, **M** = about half a day with tests, **L** = multiple days or needs an ADR.

---

## (a) Changeable product behaviour — 22 findings

| # | file:line | Value | Proposed owner | Effort |
|---|---|---|---|---|
| A1 | `apps/web/src/sign-in-form.tsx:6-19` | Six problem `title`/`body` pairs ("This email can't sign in", "That code is incorrect", "That code has expired", "Sign-in is unavailable", "This Google account can't sign in", "Google sign-in was cancelled" plus bodies) | `lib/content.ts`: new `signIn.problems.<key>` section in `publicCopySchema`, defaults in `content.json` | M |
| A2 | `apps/web/src/sign-in-form.tsx:95,107,129,132,154,156-158,160,174,217` | "Email address", "Send code"/"Sending code…", "Send a new code"/"Sending…", "Use a different email", "Enter the 6-digit code sent to {email}.", "We sent a new code." / "Codes expire after a few minutes.", "Verification code", "Verify code"/"Verifying…", "Continue with Google"/"Opening Google…" | `lib/content.ts` `signIn.*` (use a placeholder token for `{email}`, and interpolate the code length from C8) | M |
| A3 | `apps/web/src/sign-in.tsx:35,36,50,51` | Heading "Sign in" (twice), "Approved testers can sign in with an email code or Google.", "Completing Google sign-in…" | `lib/content.ts` `signIn.*`. The intro sentence must follow A5's flags. | S |
| A4 | `apps/web/src/sign-in.tsx:14,56`; `apps/web/sign-in-session.ts:6` | `"/sign-in/session"` is defined twice (literal + `signInSessionPath`). `"/sign-in"` is a literal. | `lib/routes.ts`: `APP_ROUTES.signIn`, `SIGN_IN_SESSION_PATH` | S |
| A5 | `apps/web/src/sign-in.tsx:39` | Google sign-in is always offered, and email-code sign-in is implied | `lib/features.ts`: `emailCodeSignIn`, `googleSignIn`. The UI must agree with the Clerk instance settings (section 4 item 6). | M |
| A6 | `apps/web/workspace-access.ts:53,55,58,62-63,111` | Server 404 page: `"Page not found"`, `'<a href="/app">Back to workspace</a>'`, `lang="en"`, route literals `"/sign-in"`, `"/sign-in.html"`, `"/app"`. Duplicates `copy.notFoundHeading`, `copy.backToWorkspaceLabel` and `APP_ROUTES.workspace`. | `lib/routes.ts` + `lib/content.ts`. Read the published copy (public copy store) or render the default content, never a literal. | M |
| A7 | `apps/web/index.html:2,7`; `apps/web/sign-in.html:2,7,11` | `lang="en"`, `<title>Workspace</title>`, `<title>Sign in</title>`, noscript sentence | `lib/content.ts` + `lib/locales.ts`, injected at build by a Vite `transformIndexHtml` hook from the defaults. Runtime already patches title and lang. | S |
| A8 | `apps/web/src/workspace-screen.tsx:70` | Title template `` `${heading} \| ${appName}` `` | `lib/content.ts` `titleTemplate` (low priority) | S |
| A9 | `apps/site/guest/GuestUnavailable.astro:6,10,14` | `lang="en"`, "This link is unavailable" (twice) | `lib/content.ts` `guest.unavailable*`. The guest Worker is server-rendered, so read the defaults or the public copy. | S |
| A10 | `apps/site/src/worker.ts:19` | `"Not found"` response body | `lib/content.ts` (or reuse `notFoundSiteMessage`) | S |
| A11 | `apps/site/src/content/docs/index.mdx:2-3`, `help.mdx:2-3` | Frontmatter `title`/`description` copy that duplicates `homeTitle`/`homeDescription`/`helpTitle`/`helpDescription` | Generate it from `defaultPublicContent` (Starlight route middleware or a content loader). RuntimeHead already patches at runtime, so this removes a second owner. | M |
| A12 | `apps/site/src/content/i18n/en.json:2` | `"404.text"` duplicates `copy.notFoundSiteMessage` | Generate from `defaultPublicContent` at build | S |
| A13 | `apps/site/astro.config.mjs:15`, `apps/site/public/favicon.png` | Favicon path and asset compiled in | New `lib/site.ts` branding (`faviconUrl`) in the published settings, applied by RuntimeHead | M |
| A14 | `apps/site/astro.config.mjs:12` | Starlight `title` comes from `PRODUCT_SETTINGS_JSON` **at build time**. The static HTML ships the build-time name, and RuntimeHead fixes it after load. | Acceptable as progressive enhancement. Record it in the ADR 0010 consequences, or render from the public copy. | S |
| A15 | `packages/authz/lib/policy.ts:57` | `PUBLIC_ARTIFACT_UNAVAILABLE_MESSAGE = "This artifact isn’t available."`. User copy lives in the authz package. | `lib/content.ts`. Authz should return only a code. | S |
| A16 | `packages/authz/lib/policy.ts:64-69` | Actions an expired-entitlement owner may still take: `view`, `delete`, `revoke` (D-025) | New `lib/policies.ts` (or `plans.ts`): the allowed-action set per entitlement state. The evaluator stays code. Wait until billing (phase 7) needs it. | M |
| A17 | `packages/storage/lib/service.ts:181` | "The original source is unavailable. Supply the source again." | `lib/content.ts`. The service returns a code. | S |
| A18 | `packages/storage/lib/lifecycle.ts:6` | `TEMPORARY_COPY_TTL_MS = 86_400_000`. This retention policy duplicates `limits.json.temporaryCopyTtlMs`, which nothing reads. | `lib/limits.ts`. Retention is a business setting, so make it runtime (published settings), bounded by `limitsBounds`. | M |
| A19 | `packages/example/lib/format.ts:2` | `new Intl.NumberFormat("en-US", …)` | Take a `PublicLocalization` argument (default `defaultLocalization`), as `formatNumber` in `lib/locales.ts` does | S |
| A20 | `packages/ui/lib/calendar.tsx:8-9` | `date.toLocaleDateString("en-US", …)` (twice) | `locale` / `timeZone` props fed from `PublicLocalization` | S |
| A21 | `packages/ui/lib/calendar.tsx:154`, `overlay-shared.tsx:21`, `pagination.tsx:51,58,66,72,87,130,136`, `breadcrumb.tsx:83,100`, `sidebar.tsx:253,262`, `feedback.tsx:16`, `code-block.tsx:55`, `data-table.tsx:130`, `data-table-parts.tsx:86`, `messages.tsx:127,141,223,234`, `resizable.tsx:70` | About 20 English UI-kit labels ("Select date", "Close", "Previous", "Next", "More pages", "Pagination", "Breadcrumb", "More", "Toggle Sidebar", "Loading", "Copy code"/"Copied", "Filter rows", "Select all rows", "Messages", "Jump to latest", "Details", "Trace", "Resize panels") | `packages/ui`: a `UiLabels` context or required label props. Values come from a `lib/content.ts` `uiLabels` section that apps pass in. | M |
| A22 | `packages/config/lib/locales.ts:389-392` | `dateStyle: "medium"`, `timeStyle: "short"` | `publicLocalizationSchema` `dateTimeStyle` (low priority) | S |

## (b) Deployment / operational settings — 17 findings

| # | file:line | Value | Proposed owner | Effort |
|---|---|---|---|---|
| B1 | repo root | **No `render.yaml`** (section 3 requires it for the Fastify API on Render) | `render.yaml` that declares the API service, its env var names (matching `loadApiEnv`), health check `/healthz`, and a preview/staging/production split | M |
| B2 | repo root, `apps/web` | **No `wrangler.jsonc`.** The site uses `apps/site/cloudflare.config.ts` (`cf/config`), which is a different format from the one section 3 names. `apps/web` has no Cloudflare deploy config at all, and its auth gate (`workspace-access.ts`, `sign-in-session.ts`) runs only as Vite dev/preview middleware. It cannot run on Workers as written. | Decide in an ADR: either `wrangler.jsonc` per Cloudflare app, or accept `cloudflare.config.ts` and amend the rule. Port the web auth gate to a Worker entry. | L |
| B3 | `apps/site/cloudflare.config.ts:9,11` | Worker name `"lectern-site"` (brand in the deploy id, with no per-environment name) and `compatibilityDate: "2026-08-04"` | Deploy config (`wrangler.jsonc` `env.staging` / `env.production`) | S |
| B4 | `apps/web/src/sign-in.tsx:18-19` | `maxAttempts: 1, deadlineMs: 5000` (session hand-off) | `lib/limits.ts` `signInSessionDeadlineMs`, from env with bounds. `maxAttempts: 1` is (c): POST, not idempotent. | S |
| B5 | `apps/web/sign-in-session.ts:28` | `deadlineMs: 3000` (session exchange to the API) | `lib/limits.ts` `sessionExchangeDeadlineMs` | S |
| B6 | `apps/web/workspace-access.ts:27` | `deadlineMs: 2000` (session check on every navigation) | `lib/limits.ts` `sessionCheckDeadlineMs` | S |
| B7 | `packages/auth/lib/clerk.ts:44,51` | `"https://api.clerk.com/v1/sessions/"` provider base URL; `deadlineMs: 1500` | New `lib/providers.ts` `clerk.apiBaseUrl` + `clerk.deadlineMs`, injected through `ClerkCredentials`. Read from env in `apps/api/src/env.ts`. | M |
| B8 | `packages/storage/lib/r2-store.ts:103` | Default `deadlineMs ?? 5_000` | `lib/providers.ts` `r2.deadlineMs` / `lib/limits.ts` | S |
| B9 | `packages/http/lib/retry.ts:1-4` | `DEFAULT_DEADLINE_MS 8_000`, `MAX_TOTAL_ATTEMPTS 5`, `BASE_BACKOFF_MS 100`, `MAX_BACKOFF_MS 2_000`. The same numbers sit in `limits.json` `http*`, which nothing reads. **Two owners.** | One owner: `lib/limits.ts`. `@acme/http` keeps only a hard ceiling as (c) and receives defaults from callers. Adding `@acme/config` as a dependency of `@acme/http` is a workspace dependency, so ask first. | M |
| B10 | `packages/storage/lib/service.ts:25,279` | `MAX_SIGNED_URL_LIFETIME_MS = 86_400_000` duplicates `limits.json.maxSignedUrlLifetimeMs` | The default comes from `lib/limits.ts`. The reviewed ceiling stays in `limitsBounds` (c). | S |
| B11 | `apps/api/src/public-settings-store.ts:184` | `maxAttempts = 3` (conditional-write contention retries) | `lib/limits.ts` `settingsDeliveryMaxAttempts`, wired through `apps/api/src/env.ts` | S |
| B12 | `apps/api/src/event-stream.ts:42` | `maxHistory ?? 10` (SSE replay window) | `lib/limits.ts` `eventReplayHistory` | S |
| B13 | `packages/auth/lib/workspace-session.ts:2` | `workspaceSessionLifetimeSeconds = 8 * 60 * 60` | Env-validated (`WORKSPACE_SESSION_LIFETIME_SECONDS`) with code bounds. This is a security policy, so keep it out of the runtime business store. | S |
| B14 | `packages/config/lib/settings.ts:528-535`; `apps/api/src/index.ts:133`; `apps/site/astro.config.mjs:9`; `tooling/stack/stack-environment.ts:19` | Local origins have **three owners, and they disagree on the workspace host**: `localOrigins.workspaceOrigin = http://127.0.0.1:5173`, but site and stack use `http://workspace.localhost:5173` (`localStack.workspaceHost`). `settings.ts` also hard-codes ports that `packages/local-stack` already owns. | Make `packages/local-stack` the single owner and build `localOrigins` from it. Decide which workspace host is canonical. | S |
| B15 | `tooling/ci/nightly.ts:16` | `kolkataOffsetMs = 330 * 60_000` (fixed offset) | An IANA zone `"Asia/Kolkata"` through `Intl.DateTimeFormat`, from CI config (section 13: explicit IANA zones) | S |
| B16 | `packages/config/lib/limits.ts` (structural) | Limits can only be overridden for the DB (`packages/db/lib/settings.ts:89-107`). No env parser exists for the HTTP, storage or new keys. | Add `parseLimitsEnv(env)` to `lib/limits.ts` with the `limitsBounds` refinements, called from each app's env module | M |
| B17 | `packages/db/lib/settings.ts:37-38` | Local DB URLs with dev passwords and the `slides_local` database | Local-profile only, so low priority. Move them next to `tooling/db/compose.yaml` / `packages/local-stack` so one file owns local credentials. | S |

## (c) Legitimate code constants — 24 findings

| # | file:line | Value | Why it stays in code |
|---|---|---|---|
| C1 | `packages/http/lib/retry.ts:6,12-14` | Transient statuses `408/429/5xx`, retry only `GET` | HTTP semantics, and the idempotency rule in AGENTS.md ("Retry only idempotent calls") |
| C2 | `apps/api/src/request-policy.ts:30-31,39` | CORS methods/headers, `/private/` prefix | The protocol surface the contract defines. Changing it is a security review, not a setting. |
| C3 | `apps/api/src/probes.ts:5-6,9-13` | `/healthz`, `/readyz`, SHA-256 + `timingSafeEqual` | Probe protocol, and a constant-time compare as the security invariant |
| C4 | `apps/api/src/webhook-routes.ts:9,27-40,21-22` | `x-webhook-signature`, `sha256=<64 hex>`, 128-char caps | Signature protocol and input bounds |
| C5 | `apps/api/src/error-handler.ts:25,55-57,121,130,138,147,156` | Request-ID pattern; API error `message` strings | Contract text. The UI never renders server text: `resolveWorkspaceSettingsError` swaps in `copy.*`. This becomes (a) if field-issue messages are ever shown to users. |
| C6 | `packages/api-contract/lib/errors.ts:6-10`, `private-session.ts:173-174`, `config-contract.ts:102-117` | Contract error messages | Same reason as C5. Note that `config-contract.ts` and `error-handler.ts` repeat "You do not have permission…" and "The requested record was not found.". Share one constant. |
| C7 | `packages/auth-browser/lib/email-challenge.ts:34-40`, `google-sign-in.ts:34-37`; strategies `"email_code"`, `"oauth_google"` | Clerk error codes and strategy ids | Provider protocol values, kept behind the module ("Provider identifiers never leave this module") |
| C8 | `apps/web/src/sign-in-form.tsx:166-168` | `maxLength={6}`, `pattern="[0-9]{6}"` | The provider's OTP format. Keep one exported constant in `@acme/auth-browser`, and have the A2 copy interpolate it. |
| C9 | `packages/auth/lib/workspace-session.ts:1,3` | Cookie `lectern_session`, token pattern | Security identifier. Renaming it signs everyone out, and it is not branding. |
| C10 | `apps/web/sign-in-session.ts:8,51-52` | Clerk cookie regex, `HttpOnly; SameSite=Lax; Secure` | Security invariants |
| C11 | `packages/config/lib/limits.ts:4-15` | `limitsBounds` | The reviewed ceilings that configuration may not exceed (section 4: "security invariants remain reviewed code") |
| C12 | `packages/config/lib/locales.ts:315` | `"en-US"` in `isValidTimeZone` | Probe locale for validation only. It never reaches output. |
| C13 | `packages/config/lib/deployment-settings.ts:198-222`; `apps/site/src/env.ts:16-25` | HTTPS-on-hosted rule, offline Clerk key rejection, separate public/guest/workspace/API hosts | Security invariants |
| C14 | `apps/site/src/site-headers.ts:1-9`; `apps/site/src/worker.ts:11-12` | `immutable` caching for fingerprinted assets, `no-store` on errors, `X-Robots-Tag`, guest path shape | HTTP caching protocol tied to the build's fingerprinting |
| C15 | `packages/storage/lib/r2-store.ts:20-23,140`; `r2-signing.ts:18` | Region `"auto"`, precondition statuses `404/409/412`, `AWS4-HMAC-SHA256` | R2/S3 protocol |
| C16 | `packages/db/lib/reset.ts:13-15`; `packages/db/lib/migrate.ts:52-53` | Allowed reset databases, `slides_app`/`slides_migrator` roles | Safety allow-list for a destructive dev command, and role names that migrations depend on |
| C17 | `packages/storage/lib/keys.ts:15` | Opaque key pattern | Validation invariant |
| C18 | `packages/api-contract/lib/config-contract.ts:14-25`; `packages/db/lib/runtime-config-store.ts:41-42` | `idempotencyKey ≤ 128`, `reason ≤ 500` | Validation bounds. They are defined twice, so export one schema. |
| C19 | `packages/ui/lib/code-block.tsx:50`; `sidebar.tsx:32` | `1800` ms "copied" timer; `(max-width: 767px)` | Interaction detail; a breakpoint tied to Tailwind's `md` token |
| C20 | `apps/api/src/public-settings-store.ts:232`; `packages/config/lib/settings.ts:447` | Epoch `publishedAt` for the memory store; `SETTINGS_SCHEMA_VERSION` | Sentinel; schema versioning |
| C21 | `tooling/stack/stack.ts:39-40,117,127,152`; `tooling/ci/pr-checks.ts:52,58`; `tooling/staging/private-objects.ts:15-16` | Dev-stack, CI and staging-exercise timeouts | Harness timing, not product behaviour, and never deployed |
| C22 | `apps/web/vite.config.ts:18`; `apps/site/astro.worker.config.mjs:15`; `packages/local-stack/index.ts:7` | Plugin/integration names, local copy file name | Internal identifiers |
| C23 | `apps/api/src/runtime-settings-service.ts:82` | `changedFields` key list `["appName", …, "localization"]` | Code, **but it drifts**: a new `productSettingsSchema` field would be missing from review diffs. Derive the list from the schema's keys. (S) |
| C24 | `packages/authz/lib/config-policy.ts:19-23` | Action → permission map | Security invariant |

**Counts:** (a) 22 · (b) 17 · (c) 24. Total: 63.

---

## Top 10

1. **B2 + B1**: no `wrangler.jsonc` or `render.yaml`. The web auth gate exists only as Vite middleware, so the workspace has no deployable edge config. (L, needs an ADR)
2. **A1–A3**: about 25 sign-in strings are hard-coded outside the copy contract, although the workspace shell next to them is fully runtime-driven.
3. **B9 / B10 / A18**: `limits.json` declares `http*`, `temporaryCopyTtlMs` and `maxSignedUrlLifetimeMs`, but nothing reads them. `@acme/http` and `@acme/storage` redefine the same numbers, so there are two owners and edits to the config are silently ignored.
4. **A5**: which sign-in methods are offered is not a feature flag. The UI can drift from the Clerk instance.
5. **B4–B8**: five per-call integration deadlines are literals spread across web, auth and storage.
6. **B14**: local origins have three owners, and they disagree on the workspace host (`127.0.0.1` against `workspace.localhost`).
7. **A6 / A7**: the server-rendered 404 page and the HTML shells hard-code copy, `lang="en"` and the `/app` route.
8. **A20 / A21**: the UI kit hard-codes the `en-US` locale and about 20 English labels.
9. **B16**: limits have no env parser apart from the DB keys, so operators cannot tune budgets per environment.
10. **C23**: the review diff key list is hand-maintained, so new settings fields drop out of review silently.

---

## Workstreams (disjoint file sets)

**WS-0 (config contract) lands first.** WS-1 to WS-5 then run in parallel without sharing files. Only `packages/config/index.ts` exports are shared inside WS-0, which is why WS-0 is one branch, split into PRs under 400 lines (0a copy/routes/features, 0b limits/providers, 0c locales/site/local origins).

| WS | Scope | Files | Findings |
|---|---|---|---|
| **WS-0** Contract expansion | Add the schema keys and defaults for everything below; `parseLimitsEnv`; new `providers.ts`, `site.ts`; build local origins from `local-stack` | `packages/config/**` (`index.ts`, `lib/content.ts`, `lib/routes.ts`, `lib/features.ts`, `lib/limits.ts`, `lib/locales.ts`, `lib/settings.ts`, new `lib/providers.ts`, new `lib/site.ts`, `defaults/*.json`, `tests/**`) | Schema side of A1–A13, A15, A17, A18, A21, A22, B4–B12, B14, B16 |
| **WS-1** Web consumers | Sign-in copy, routes, feature flags, deadlines from limits, server 404 page, HTML shells | `apps/web/src/sign-in-form.tsx`, `sign-in.tsx`, `workspace-screen.tsx`, `apps/web/sign-in-session.ts`, `workspace-access.ts`, `index.html`, `sign-in.html`, `vite.config.ts` and their tests | A1–A8, B4–B6, C8 (copy side) |
| **WS-2** Site consumers | Guest page, worker 404 text, generated frontmatter and i18n, favicon via branding | `apps/site/guest/**`, `apps/site/src/worker.ts`, `apps/site/src/content/**`, `apps/site/src/components/RuntimeHead.astro`, `apps/site/astro.config.mjs`, `apps/site/public/favicon.png` (**not** `cloudflare.config.ts`) | A9–A14 |
| **WS-3** API consumers | Store retry and SSE history from limits, `changedFields` from the schema, remove the local-origin fallback | `apps/api/src/public-settings-store.ts`, `event-stream.ts`, `runtime-settings-service.ts`, `index.ts`, `env.ts` and their tests | B11, B12, B14 (API side), C23 |
| **WS-4** Server packages | Injected budgets and provider base URL; copy becomes codes; entitlement policy input; one owner for TTL and lifetime | `packages/http/**`, `packages/storage/**`, `packages/auth/**`, `packages/authz/**`, `packages/api-contract/lib/{errors,config-contract}.ts` (C6/C18 dedupe) | A15–A18, B7–B10, B13, C6, C18 |
| **WS-5** UI kit + example | Label context or props, locale props, example takes a localization | `packages/ui/lib/**`, `packages/example/**` | A19–A21 |
| **WS-6** Deployment | ADR on `wrangler.jsonc` against `cf/config`; `render.yaml`; per-environment worker names; web Worker entry; nightly IANA zone; local DB credential home. 2026-12-27, `t3/deployment-config`: B1 was already resolved: ticket 12 generated `render.yaml` with `/healthz` and manual deploys from `stage`. Production is Phase 15. B2: [ADR 0012](../../docs/adr/0012-cloudflare-deploy-config.md) and [D-041](decisions.md#d-041--workers-deploy-from-generated-wranglerjsonc-named-per-environment) choose the generated `wrangler.jsonc`, with `cloudflare.config.ts` as the site's build input. The web access check now runs on Fetch API requests (`apps/web/workspace-guard.ts`), and `apps/web/worker.ts` runs it in front of the asset binding. Unit tests cover it with `tests/fakes/workers-assets.ts`, which the owner approved keeping on 2026-12-27. It has not run on workerd: a workerd e2e for the workspace Worker belongs to tickets 14 and 15. B3 ([ticket 22](issues/22-site-worker-name.md)): `workerDeployment` names each Worker per environment and owns the compatibility date. B15: `tooling/ci/nightly.ts` reads the zone and local start time from `tooling/ci/nightly-schedule.json` through `Intl.DateTimeFormat`. B17: `localDatabase` in `@acme/local-stack` owns the local credentials, as a separate export from `localStack` so no app bundle carries them, and `tooling/db/compose.test.ts` keeps `compose.yaml` and `init-db.sql` in step. The policy test is `tooling/policy/deploy-config.test.ts` (owner-approved, needs the owner's review). The site Worker's bindings are now zod-validated (`parseSiteWorkerBindings`) so that the test has a parser to check. | new `render.yaml`, new `apps/*/wrangler.jsonc`, `apps/site/cloudflare.config.ts`, new `docs/adr/0011-*.md`, `tooling/ci/nightly.ts`, `tooling/db/**`, `packages/local-stack/**` (`packages/db/lib/settings.ts` B17 moves here too) | B1–B3, B15, B17 |
| **WS-7** Guardrails | The rules below with ast-grep tests. Land them after WS-1 to WS-5, or ship each rule with its fix branch. 2026-12-27: WS-2's regex template check (`apps/site/src/template-copy.test.ts`) cannot see markup inside expressions (`{cond && <p>…</p>}`, ternaries), strings inside `<script>`, or a brace inside a string. Cover these in the WS-7 ast-grep rules, or with a parser-based check where ast-grep has no Astro or MDX grammar. 2026-12-27, `t3/config-guardrails`: the six ast-grep rules below and `safe-fetch-budget` landed with tests, each with a Tsx twin that jscpd skips ([ticket 23](issues/23-share-ast-grep-rule-bodies.md) asks for `utilDirs` instead). `apps/site/src/template-copy.ts` and `template-budgets.ts` now read templates with the Astro compiler and close all three gaps, and check `safeFetch` budgets in `<script>` blocks. Real hits: A19 fixed by cherry-picking WS-5's `df87f5b`; B3 (`"lectern-site"`) is ignored by `brand-literal` with a comment that links [ticket 22](issues/22-site-worker-name.md). After WS-5 merged, `literal-ui-copy` covers `packages/ui/lib/**/*.tsx` and `hard-coded-locale` covers `packages/ui/**` (A20, A21). The one hit, the stylesheet that `chart.tsx` writes into a `<style>` element, is allowed: a `<style>` element's content is never shown. WS-0's `packages/config/tests/lib/limits-contract.test.ts` and `settings-review.test.ts` already cover the config-contract test. Not done: the `tooling/policy/**` deploy-config test, which needs a human reviewer. | `config/ast-grep/rules/*.yml`, `config/ast-grep/tests/**`. A `tooling/policy/**` test needs a human reviewer under AGENTS.md. | All |

Caveats:
- WS-6 touches `apps/site/cloudflare.config.ts`, so WS-2 must leave it alone.
- If WS-4 adds `@acme/config` to `@acme/http`, that is a dependency change to ask about. Callers could pass the budgets instead.
- `.github/**` (the nightly schedule) is protected, so a human must change it.

---

## Guardrail rules

| Rule (ast-grep unless noted) | Matches | Scope / ignores | Catches |
|---|---|---|---|
| `literal-ui-copy` | `kind: jsx_text` with regex `[A-Za-z]{2,}`; string values of JSX attributes `aria-label`, `title`, `placeholder`, `alt`, `label` | `apps/**/src/**/*.tsx`, then `packages/ui/lib/**` after WS-5; ignore tests and stories | A1–A3, A21 |
| `literal-integration-budget` | `pair` with key regex `^(deadlineMs\|maxAttempts\|timeoutMs\|maxHistory\|ttlMs)$` whose value `kind: number`; default params `$NAME = $NUM` with name regex `(Attempts\|Ms\|History)$`. Allow `maxAttempts: 1` (non-idempotent). | `apps/**`, `packages/**`; ignore `packages/config/**`, `tooling/**`, tests | B4–B8, B11, B12 |
| `duration-constant-outside-config` | `export const $N = $V` with `N` regex `_(MS\|SECONDS\|TTL\|ATTEMPTS)$` and `V` a number or arithmetic | ignore `packages/config/**` | B9, B10, A18, B13 |
| `hard-coded-locale` | A string matching `^["'][a-z]{2,3}(-[A-Za-z]{2,4})*["']$` as the first argument of `new Intl.$F(…)` or `$X.toLocale$Y(…)`; also `toLocale*String()` with no locale argument | ignore `packages/config/lib/locales.ts` (keeps C12) | A19, A20 |
| `route-literal` | A string matching ``^["'`]/(app\|help\|sign-in)(/\|["'`])`` | ignore `packages/config/lib/routes.ts`, tests, e2e | A4, A6 |
| `brand-literal` | A string with regex `(?i)\blectern\b` | `apps/**`, `packages/**/lib`; ignore `packages/config/defaults/**`; allow-list C9's cookie and C22 identifiers | B3, future branding leaks |
| Vitest content check (not ast-grep: there is no Astro/MDX/HTML grammar) | Text nodes in `apps/site/**/*.astro`, `*.mdx` frontmatter `title`/`description`, and `apps/*/**.html` that is not generated from `defaultPublicContent` | `apps/site`, `apps/web` | A7, A9, A11, A12 |
| Policy test (`tooling/policy/**`, human reviewer required) | `render.yaml` and each Cloudflare app's deploy config exist; every env var name they declare is accepted by the matching zod env parser, and every required parser var is declared | repo root, `apps/*` | B1–B3 |
| Config-contract test (`packages/config/tests`) | Every key in `defaults/limits.json` is consumed through a typed accessor (referenced outside `packages/config`), and `changedFields` equals the keys of `productSettingsSchema` | `packages/config` | B9, B10, A18 dead keys; C23 |

Category (c) needs no rule. Its literals stay where they are, and the ignore and allow-lists above keep them out of the rules. Existing `scattered-environment` and `raw-outbound-http` stay as they are. `literal-integration-budget` adds the budget half that `raw-outbound-http` leaves out.
