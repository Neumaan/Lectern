# Decisions Not in `finalstack.md`

Consolidated inventory of every concrete engineering, quality, complexity, tooling, library, architecture, workflow, security, design, database, billing, and product decision documented across this repository (and enforced in its configuration/policy files) that is **missing from, narrower in, or overridden relative to** [`docs/archive/original-references/finalstack.md`](../original-references/finalstack.md).

> **Baseline compared:** `docs/archive/original-references/finalstack.md` (462 lines, SHA-256 `25330C31F444040B6258677ADE30BF23210B93B1353AF6C8A270785E517C0B9E`, verified byte-for-byte identical to the attached `finalstack.md`).
>
> **Note on `docs/archive/original-references/FINAL.md`:** That file is **not** a copy of `finalstack.md` — it is the earlier supplied *Notebench build plan* (101 lines, SHA-256 `13B96767…A6AA`).
>
> **Repository authority hierarchy** (`docs/archive/original-references/previous-guide.md`): `.scratch/phase-*/decisions.md` (source of truth) → `docs/adr/` (rationale) → `.scratch/phase-*/spec.md` (derived only from graded decisions) → `docs/archive/research/registry.md` (evidence, never authority). Grades: **A** = verified by execution, **B** = verified by primary source, **C** = confirmed by grilling decision. Assumptions live in `assumptions/` and are never cited by specs.

---

## Contents

1. [Overrides, Replacements & Conflicts with `finalstack.md`](#1-overrides-replacements--conflicts-with-finalstackmd)
2. [Code Complexity, File/Function Size, Duplication & Formatting Limits](#2-code-complexity-filefunction-size-duplication--formatting-limits)
3. [Dead Code, Leftovers, Comments & Forbidden Code Patterns](#3-dead-code-leftovers-comments--forbidden-code-patterns)
4. [TypeScript 7 Compiler Strictness, Imports & Package Boundaries](#4-typescript-7-compiler-strictness-imports--package-boundaries)
5. [Error Handling, Logging & Outbound HTTP (`better-result` & `@acme/http`)](#5-error-handling-logging--outbound-http-better-result--acmehttp)
6. [Testing, Coverage, Mutation & Verification Rules](#6-testing-coverage-mutation--verification-rules)
7. [UI Quality, Performance Budgets & Authorship Design System](#7-ui-quality-performance-budgets--authorship-design-system)
8. [Git Workflow, Branch Protection, CI, Hooks, Security & PR Rules](#8-git-workflow-branch-protection-ci-hooks-security--pr-rules)
9. [Runtime, Processes, Local Ports, Hosting & Package Inventory](#9-runtime-processes-local-ports-hosting--package-inventory)
10. [Database, Identity, Authz, Outbox & Security Rules](#10-database-identity-authz-outbox--security-rules)
11. [Product, Domain, Billing, AI, Media, Sharing & Export Decisions](#11-product-domain-billing-ai-media-sharing--export-decisions)
12. [Pinned & Selected Package Versions Reference](#12-pinned--selected-package-versions-reference)
13. [Explicitly Excluded & Deferred Items](#13-explicitly-excluded--deferred-items)
14. [Still-Open Decisions (Not Finalized Yet)](#14-still-open-decisions-not-finalized-yet)

---

## 1. Overrides, Replacements & Conflicts with `finalstack.md`

Where the repository explicitly disagrees with, narrows, or conflicts internally against `finalstack.md`:

| Topic | `finalstack.md` says | Repository decision | Source |
|---|---|---|---|
| **Client router** | React Router, data-router mode (§5) | **TanStack Router** (React Router data mode explicitly rejected) | `D-020`, `D-027`, log §19 Q49, `tech-stack.md` |
| **Background jobs** | Inngest (§7, §12) | **In-process runner** + durable Postgres job/attempt table + disposable Upstash progress. **Inngest, BullMQ, and separate queue services rejected.** | `D-026`, `ADR 0009`, log §19 Q50 |
| **Error handling / Result type** | Generic `AppError`, `assertFound`, `safeTry`, `safeFetch` (§7) | **`better-result@3.0.1`** in `@acme/errors` (own error vocabulary, never copied from another project). **`neverthrow@8.2.0` rejected.** | `D-032`, log §32, `.scratch/phase-2-shared-packages/errors-research.md` |
| **AI tracing (Langfuse)** | Primary shared AI tracing destination from first release (§12) | **Optional**; hosted **Langfuse Cloud Hobby** over HTTPS, off by default via validated config. Self-hosting in main/converter processes rejected. | `D-031`, log §19 Q52 & Q54 |
| **PDF export** | `@react-pdf/renderer` (§11) | **Excluded for decks.** Primary path: existing Go converter (**Gogonbutter** `POST /v1/convert`). **Typst** fallback *only* when Gogonbutter is unreachable. | `D-016`, `D-029`, `tech-stack.md` |
| **FFmpeg / A/V** | Conditional media processing (§11) | **Explicitly excluded** along with MP3/MP4 ingestion and narrated MP4 export. | `docs/product.md#slides-v1-features`, `.scratch/phase-1.../spec.md` |
| **Linter / formatter tools** | Oxfmt + Oxlint only (§2, §14) | **Prettier rejected.** Retains **narrow Biome** (`@biomejs/biome`) for cognitive complexity (`A2`) and focused/skipped test rules (`F8`), plus **`oxc-parser`** for comment/test AST checks. | `D-015`, `tooling/policy/complexity.ts`, `tooling/policy/test-policy.ts` |
| **Where checks run** | "Required checks must run in CI" (§14) | **Local-test / fast-CI split**: Vitest, real-stack Playwright E2E, UI audits, full repo-wide Stryker, and diff branch coverage run **locally** and attach to PRs. Hosted GitHub Actions runs **`Promotion branch`** + fast **`Source quality`** static checks only. | `D-032`, `phase-1-monorepo-and-quality-baseline.md`, `.github/workflows/complexity.yml` |
| **Undo / redo state** | `Zustand + zundo` (§5) | `D-027` / `tech-stack.md` adopt **`Zustand + Immer patches`**. *Internal note:* Phase 2 `ui-research.md` also lists `zundo@2.3.0` as deferred. | `D-027`, `ADR 0009`, `.scratch/phase-2.../ui-research.md` |
| **Apps & packages layout** | `apps/marketing` + `apps/web` + `apps/api`; 10 sample packages (§17) | Checkout uses **`apps/site`** (Astro/Starlight), `apps/web`, `apps/api`. Adds `@acme/local-stack`, `@acme/logger`, `@acme/ids`, `@acme/authz`, `@acme/artifacts`, `@acme/http`. | `.scratch/phase-1-monorepo-and-quality-baseline/spec.md#phase-1-monorepo-and-quality-baseline`, `.scratch/phase-2.../spec.md` |
| **UI primitives & icons** *(internal doc staleness)* | shadcn/ui + Base UI (`@base-ui/react`) + `lucide-react` (§5) | Matches `D-027`, `docs/design.md`, Phase 2 spec. *Stale contradiction:* `.scratch/phase-1.../spec.md` lines 266, 467–468 still mention **Radix** and **Phosphor**. | `D-027`, `docs/design.md`, `.scratch/phase-2.../spec.md` |
| **Slide canvas dimensions** *(internal conflict)* | Not specified | **`1920 × 1080`** adopted in `D-030` / `feature.md`. Earlier `references/SLIDES.md` still says **`1280 × 720`**. | `D-030`, `docs/product.md#slides-v1-features`, `references/SLIDES.md` |
| **Launch export formats** *(internal conflict)* | Not specified | **4 downloadable outputs + share link** (PPTX, PDF, per-slide PNG, standalone HTML, share link) in `D-008` / `feature.md`. Earlier `FINAL.md` / `SLIDES.md` list **3** (PNG internal only). | `D-008`, `docs/product.md#slides-v1-features`, `references/FINAL.md`, `references/SLIDES.md` |
| **`skipLibCheck`** *(approved exception)* | Not specified | Policy mandates `skipLibCheck: false` everywhere. On **2026-12-20**, owner approved **`skipLibCheck: true` in `apps/site/tsconfig.json` only** (76 upstream Astro/Starlight errors). | `tsconfig.base.json`, `apps/site/tsconfig.json`, `docs/archive/research/wiki/phase-1-quality.md` |
| **Node.js version** *(updated)* | Not pinned | Phase 1 spec originally said `26.15.0`; owner approved **`26.15.1` LTS** on 2026-12-19 (`package.json` pins `26.15.1`). | `package.json`, `docs/archive/research/wiki/phase-1-quality.md` |
| **`packages/example`** *(kept)* | "when useful" (§17) | Owner approved keeping `packages/example` as contributor template despite tension with `P1-SCOPE-04`. | `docs/archive/research/wiki/phase-1-quality.md`, `packages/README.md` |
| **First-month product metrics** *(internal conflict)* | Not specified | Log §21 Q74 & [original specification plan](../../roadmap.md) list 4 launch metrics; log §31 says Spec 2 omits product-success metrics & first-month measurement requirement. | `docs/archive/research/early-grilling.md` §21 & §31, [original specification plan](../../roadmap.md) |
| **Dependency star-count rule** | "No minimum GitHub-star requirement" (§18) | Explicitly confirmed: **GitHub star counts play NO role** in adoption decisions (superseding older named exceptions). | `D-032`, log §19 Q53 |
| **Desktop/mobile Rust apps** | Conditional (§6) | **No native mobile/desktop apps in V1.** Web-only. | `D-020`, `docs/product.md#slides-v1-features` |

---

## 2. Code Complexity, File/Function Size, Duplication & Formatting Limits

Enforced by `pnpm quality` (`node tooling/policy/complexity.ts`), `pnpm dup`, pre-push, and required PR CI (`Source quality`).

### Complexity & Size Rules (`A1`–`A6`)

| Rule ID | Metric | Max Allowed | Severity | Enforcing Tool / Config | Notes |
|---|---|---:|---|---|---|
| **A1** | Cyclomatic complexity per function | **10** | Error | Oxlint (`tooling/policy/complexity.oxlint.json`: `eslint/complexity`) | Fails gate on 11+ |
| **A2** | Cognitive complexity per function | **15** | Error | Biome (`tooling/policy/complexity.biome.json`: `noExcessiveCognitiveComplexity`) | Narrow Biome config (`preset: "none"`) |
| **A3** | Function length (physical lines) | **40** | Error | Oxlint (`eslint/max-lines-per-function`, `IIFEs: true`) | Includes IIFEs |
| **A4** | File length (physical lines) | **300** | Error | Custom checker (`tooling/policy/complexity.ts`: `maxFileLines = 300`) | Physical lines incl. blanks, comments, complete Astro files, tests, tooling, `.husky/pre-push` |
| **A5** | Block nesting depth | **3** | Error | Oxlint (`eslint/max-depth`) | Code block nesting |
| **A6** | Parameters per function | **4** | **Warning (blocks gate)** | Oxlint (`eslint/max-params`) | Run with `--deny-warnings`, so 5+ params fails push & PR CI |

- **Scope:** First-party `.js/.cjs/.mjs/.ts/.cts/.mts/.jsx/.tsx/.astro`, `.css/.scss/.html/.sh/.ps1/.sql/.json/.jsonc/.yaml/.yml`, and `.husky/pre-push`. Excludes `node_modules`, `dist`, `coverage`, `vendor`, `.astro`, `.turbo`, lockfiles, and prose docs.
- **Self-testing requirement:** Verify each threshold with at-limit and over-limit test cases (`tooling/policy/complexity.test.ts`).
- **Batching:** `complexity.ts` batches CLI args under `8,000` bytes.

### Duplication Limit (`pnpm dup`)

- **Tool:** `jscpd` (`5.4.3`) with default block size.
- **Command:** `jscpd --threshold 0 --fail-on-empty --no-tips tooling apps packages config tests playwright.config.ts .dependency-cruiser.cjs .dependency-cruiser.test.ts`
- **Decision:** **0% threshold — fail on any detected duplicate block.**

### Formatting Settings (`.oxfmtrc.json`)

- `printWidth`: **`115`**
- `endOfLine`: **`"lf"`**
- `sortPackageJson`: **`false`**

---

## 3. Dead Code, Leftovers, Comments & Forbidden Code Patterns

### Dead Code & Leftover Rules (`C1`–`C6`)

| Rule ID | Rule | Severity | Enforcement |
|---|---|---|---|
| **C1** | Reject unused exports, files, functions, parameters, and dependencies | Error | **Knip** (`knip.json`) + TS `noUnusedLocals` & `noUnusedParameters` |
| **C2** | Reject disabled/commented-out code inside comments (allows JSDoc `@example`) | Error | `oxc-parser` AST check in `tooling/policy/test-policy.ts` |
| **C3** | When adding a replacement leaves an old function with zero references, delete the old function | Error | Spec policy (`phase-1-monorepo-and-quality-baseline.md`) |
| **C4** | Reject unreachable branches, constant conditions, constant binary expressions | Error | Oxlint (`no-unreachable`, `no-constant-condition`, `no-constant-binary-expression`) |
| **C5** | Reject leftover debug output: `console.*`, `debugger`, restricted global `print` (`window.print()` allowed for user-facing print actions) | Error | Oxlint (`no-console`, `no-debugger`, `no-restricted-globals: ["print"]`) |
| **C6** | Remove code serving no current purpose (incl. commented-out disabled code) | Error | Spec policy + `C2` |

### Suppression Comment Rule (`P1-TYPE-02`)

Enforced by `tooling/policy/test-policy.ts` over `@ts-ignore`, `@ts-expect-error`, `eslint-disable*`, `oxlint-disable*`, `biome-ignore`:
- Must include **both** a linked issue (`#123` or `https://...`) **and** a written reason containing **at least 2 alphabetic words** (min 2 letters each).

### Exact `ast-grep` Structural Rules (`config/ast-grep/rules/*.yml`)

Configured via `sgconfig.yml` with `languageGlobs` mapping `*.js/*.mjs/*.cjs` → `typescript` and `*.jsx` → `tsx`:

| Rule ID | Scope | Blocks |
|---|---|---|
| `unsafe-type-assertion` | TypeScript | `$VALUE as any`, `$VALUE as unknown as $TARGET` |
| `unsafe-type-assertion-tsx` | TSX | `$VALUE as any`, `$VALUE as unknown as $TARGET` |
| `raw-database-client` | `apps/**`, `packages/**` (except `packages/db/**`) | Imports/requires/re-exports of `pg`, `drizzle-orm`, `@neondatabase/serverless` |
| `application-generated-database-id` | `apps/**`, `packages/**` | `{ id: randomUUID() }` / `{ id: $CRYPTO.randomUUID() }` inside `$DB.insert($TABLE).values($ROW)` |
| `scattered-environment` | `apps/**`, `packages/**` (except `apps/api/src/index.ts`, `apps/site/astro.config.mjs`, `apps/*/src/env.ts`, `packages/config/**`) | Direct `process.env`, `process["env"]`, `globalThis.process.env`, `import.meta.env`, etc. |
| `raw-outbound-http` | `apps/**`, `packages/**` (except `packages/http/**`) | Direct `fetch(...)`, `globalThis.fetch`, `window.fetch`, imports of `axios` or `got` |
| `branch-on-test-environment` | `apps/**`, `packages/**`, `tooling/**`, `config/**` | Checking `VITEST`, `JEST_WORKER_ID`, or `NODE_ENV === "test"` / `!== "test"` |

### Oxlint Strictness (`.oxlintrc.json`)

- **Plugins:** `eslint`, `oxc`, `typescript`, `react`, `jsx-a11y`, `promise` (plus **`oxlint-tsgolint`** via `--type-aware --deny-warnings`; wiki notes **211 strict type-aware rules** active).
- **Categories:** `"correctness": "error"`.
- **Notable explicit error rules:** `no-explicit-any`, `no-floating-promises`, `no-misused-promises`, all 5 `no-unsafe-*`, `switch-exhaustiveness-check`, `react/rules-of-hooks`, `react/exhaustive-deps`, `jsx-a11y/{alt-text,anchor-ambiguous-text,anchor-has-content,click-events-have-key-events}`, `promise/{always-return,catch-or-return,no-multiple-resolved,no-promise-in-callback,no-return-wrap,param-names,prefer-await-to-then,prefer-catch}`, `ban-ts-comment`, `consistent-type-imports`, `no-import-type-side-effects`, `no-non-null-assertion`, `no-deprecated`, `no-dynamic-delete`, `no-empty-object-type`, `no-invalid-void-type`, `no-namespace`, `no-unsafe-type-assertion`, `only-throw-error`, `prefer-nullish-coalescing`, `require-await`, `return-await`, `use-unknown-in-catch-callback-variable`, `no-require-imports`, `prefer-promise-reject-errors` (non-test source files).

### Additional `AGENTS.md` Rules Not in `finalstack.md`

- **Single package per cross-cutting concern:** `@acme/logger` (never `console.*`), `@acme/http` (never `fetch`/`axios`/`got`), `@acme/db` (tenant context only), `@acme/authz` (never inline `if (user.role === ...)`), `@acme/auth` (never custom tokens/passwords), `@acme/ids` (never plain `string` for tenant/user/org IDs).
- **Money:** Integer minor units or `dinero.js` — never floating-point numbers.
- **Error swallowing forbidden:** Never `catch { return [] }` without logging and a typed error.
- **No mocking first-party modules:** Mock only third-party boundaries with approved fakes in `tests/fakes/`.
- **No hardcoded sample data, `TODO`, `stub`, `placeholder`, `for now` left behind.**
- **Do not add dependencies without asking** (name package, reason, maintainers, last release, install scripts).

---

## 4. TypeScript 7 Compiler Strictness, Imports & Package Boundaries

### Exact `tsconfig.base.json` Compiler Options

`finalstack.md` only says "maintain a dedicated type-check command". The repo locks all 19 flags:

| Flag | Value |
|---|---|
| `target` | `"ESNext"` |
| `strict` | `true` |
| `noUncheckedIndexedAccess` | `true` |
| `exactOptionalPropertyTypes` | `true` |
| `noImplicitOverride` | `true` |
| `noImplicitReturns` | `true` |
| `noFallthroughCasesInSwitch` | `true` |
| `noPropertyAccessFromIndexSignature` | `true` |
| `noUnusedLocals` | `true` |
| `noUnusedParameters` | `true` |
| `verbatimModuleSyntax` | `true` |
| `isolatedModules` | `true` |
| `erasableSyntaxOnly` | `true` |
| `forceConsistentCasingInFileNames` | `true` |
| `allowUnreachableCode` | `false` |
| `allowUnusedLabels` | `false` |
| `allowImportingTsExtensions` | `true` |
| `resolveJsonModule` | `true` |
| `skipLibCheck` | `false` *(exception: `true` in `apps/site/tsconfig.json` ONLY — approved 2026-12-20 due to Astro 7.5.2 & Starlight 0.43.3 upstream TS7 declaration errors)* |
| `noEmit` | `true` |

- **TypeScript 7.0.2 is the sole typechecker** (no second TS version). Astro templates stay thin; logic lives in `.ts`/`.tsx`.
- **Explicit `.ts` extensions** for internal TypeScript source imports.
- **NO TypeScript path aliases.**
- **Buildless internal `.ts` packages:** Export raw `.ts` source (Node 26 strips types; Vite/Astro compile natively). **No `tsdown` rebuild step** for internal packages.
- **Docker images:** Use `turbo prune --docker`.
- **No Nx**; single pnpm lockfile.

### `dependency-cruiser` Rules (`.dependency-cruiser.cjs`)

Uses **`parser: "swc"`** (`@swc/core`) because `dependency-cruiser 18.9.1` cannot read the TS 7.0 compiler API. All 14 rules are `severity: "error"`:

1. `private-package-entry` — non-package code cannot import past `packages/<pkg>/index.ts`.
2. `private-package-entry-across-packages` — packages cannot import another package's internals (tests exempted from own package).
3. `workspace-package-name` — non-package code must use package name, not local relative path to `packages/<pkg>/index.ts`.
4. `workspace-package-name-across-packages` — cross-package imports must use package name, not relative path.
5. `tests-through-entrypoints` — package tests must import production code via `index.ts`.
6. `production-to-test` — production code cannot import test files.
7. `production-to-dev-dependency` — production code cannot import `npm-dev` / `npm-no-pkg` deps.
8. `app-to-app` — apps never import another app.
9. `package-to-app` — packages never import `apps/*`.
10. `browser-to-node` — `apps/web/src/`, `apps/site/src/(client|edge)/`, `packages/ui/` cannot reach `packages/(logger|db|auth|billing)`, `pg`/`pino`/`dodopayments`, or Node built-ins.
11. `api-to-browser` — `apps/api/` cannot reach browser/edge code or `react-dom`.
12. `unresolved` — no unresolvable imports (outside `apps/site/src/content.config.ts`).
13. `unresolved-site-content` — `apps/site/src/content.config.ts` allows only `astro:content` as virtual module.
14. `circular` — zero circular dependencies.

### `syncpack`, `pnpm-workspace.yaml`, `turbo.json` & `knip.json`

- **`.syncpackrc.json`:** `strict: true`. Internal `$LOCAL` deps pinned to `"workspace:*"`. **Every non-exact external version specifier (`!exact`) is banned** across `prod`, `dev`, `peer`, `overrides`, `pnpmOverrides`, `resolutions`.
- **`pnpm-workspace.yaml`:**
  - `engineStrict: true`
  - `verifyDepsBeforeRun: error`
  - `allowBuilds`: `"@ast-grep/cli": false`, `"@swc/core": false`, `esbuild: false` (build scripts explicitly disabled)
  - **24-hour release-age window** (e.g., Turborepo `2.11.17` & `fast-check 5.0.1` skipped); `minimumReleaseAgeExclude: ["knip@6.56.2"]`
  - `overrides`: `@astrojs/starlight>@astrojs/mdx: 8.1.6`, `@stryker-mutator/core@10.1.1>minimatch: 11.0.12`, `css-select@6.0.0>css-what: 8.1.0`, `svgo@4.1.0>css-what: 8.1.0`, `typed-rest-client@2.3.1>qs: 6.17.1`
  - `permissions`: `@tanstack/react-router: { skills: false }`
- **`turbo.json`:** `"remoteCache": { "enabled": false }`; `globalDependencies: ["tsconfig*.json", "packages/local-stack/index.ts", "pnpm-workspace.yaml"]`; build `env` allowlist: `NODE_ENV`, `APP_PROFILE`, `PRODUCT_SETTINGS_JSON`, `PUBLIC_SITE_ORIGIN`, `PUBLIC_WORKSPACE_URL`, `VITE_PUBLIC_SITE_ORIGIN`, `VITE_API_ORIGIN`; `dev` and `start` uncached & persistent.
- **`knip.json`:** `ignoreDependencies: ["@biomejs/biome"]`, `ignoreBinaries: ["actionlint", "gitleaks", "osv-scanner", "zizmor"]`.

---

## 5. Error Handling, Logging & Outbound HTTP (`better-result` & `@acme/http`)

- **Selected Result library:** **`better-result@3.0.1`** (2026-08-11, MIT, `dmmulroy`, no install scripts; v3 breaks v2 tagged errors & serialization). Provides `Result<T, E>`, `mapError`, `andThen`, `Result.gen` with `yield*`, `TaggedError`, `Panic`, `Result.codec`.
- **Rejected alternative:** **`neverthrow@8.2.0`** (2025-02-21, MIT, `delgado14`) — maintainer posted Jan 2026 having limited time for nontrivial issues/PRs and encouraging forks.
- **Boundary ownership:**
  - `@acme/errors`: domain error variants and typed Results (**written fresh**, never copied from another project per `D-019`).
  - `@acme/api-contract`: public error codes, HTTP status codes, Zod error data, exhaustive adapter mapping from domain variants.
  - Fastify: canonical `requestId` set *before* input validation, shared between API response and Pino log (`@acme/logger`).
- **Public error allowlist & response shape:**
  - Built from an explicit allowlist. Fields: **stable code**, **safe English message**, **Fastify request ID** (validation errors may add approved field paths + actionable English guidance).
  - Exact approved temporary failure copy: **`"We couldn’t load your workspace settings. Try again."`**
  - UI offers manual **Retry** + displays request ID reference; browser treats error text from unrecognized responses as untrusted.
  - **Never leak publicly:** stack traces, raw exception messages, raw Zod issues, config values, provider responses, cause chains, or DB details (note: Pino header redaction does *not* sanitize error messages or causes).
  - Missing/invalid required startup config **blocks startup** and reports failing field + constraint without exposing values.
- **`@acme/http` (`safeFetch` on `ky@2.3.0`):**
  - **8-second total outbound budget** (all attempts + backoff delays combined).
  - **GET-only automatic retries:** **up to 4 retries after initial attempt (max 5 total attempts)**.
  - Transient failures only (connection drop, rate limit, temporary upstream outage); stop immediately on cancellation, permanent failure, or deadline expiry.
  - **Backoff with jitter**; honor valid `Retry-After` only if it fits remaining budget.
  - **Single retry layer rule:** Retry at *one* layer per operation so attempts never multiply. Writes, payments, and jobs use workflow idempotency/reconciliation.
  - Phase 2 supports **JSON** and empty **`204`** responses; provider adapters supply Zod schemas; streaming/file transfers added with first consumers.
  - Separate SSRF-hardened `fetchUserUrl` boundary for user-supplied URLs (never mix with `safeFetch`).

---

## 6. Testing, Coverage, Mutation & Verification Rules

### Test Policy Rules (`F1`–`F8`)

| Rule ID | Requirement | Severity | Enforcement |
|---|---|---|---|
| **F1** | Every first-party executable source file has a matching test file (`foo.ts` → `foo.test.ts`; incl. Astro sources; excludes generated & `.d.ts`) | Error | `tooling/policy/test-policy.ts` |
| **F2** | Tests must assert actual behavior; reject zero-assertion tests, `expect(true)`, and tautological `expect(x).toBe(x)` | Error | `tooling/policy/test-policy.ts` |
| **F3** | Reject snapshot-only tests and mocking first-party modules (`./`, `../`, `@acme/`, `@slides/`) | Error | `tooling/policy/test-policy.ts` |
| **F4** | **≥ 90% mutation score on changed source files** (derived from **full local repo-wide Stryker** run, not changed-file-only Stryker); review surviving mutants | Error | `tooling/evidence/local-evidence.ts` (`minimum = 90`) |
| **F5** | **≥ 90% branch coverage** of branches whose condition/body intersects changed lines (0 changed branches = N/A, not 100%) | Error | `tooling/evidence/local-evidence.ts` (`minimum = 90`) |
| **F6** | New behavior test must fail on old code and pass on new code | Error | PR evidence |
| **F7** | Derive tests from spec and write before implementation (chronology warning if unverifiable) | Warning | PR evidence |
| **F8** | Reject focused/skipped tests (`it.only`, `it.skip`, etc.), deleted assertions, or weakened tests | Error | Biome + review |

### Concrete Test & Tooling Decisions

- **Stryker (`stryker.config.json`):** `testRunner: "vitest"`, `coverageAnalysis: "perTest"`, `concurrency: 4`, `reporters: ["clear-text", "json"]`, **`tempDirName: "../.slides-mutation-tmp"`** (outside working tree, no `--inPlace`), **`tsconfigFile: "__stryker_skip_ts7__.json"`** (intentionally nonexistent workaround for TS 7 removing `ts.parseConfigFileTextToJson`). Mutates ALL first-party apps/packages/tooling/config (not just billing!).
- **Vitest:** `vitest run --maxWorkers=4`, V8 coverage (`@vitest/coverage-v8`).
- **Playwright (`playwright.config.ts`):** `workers: 1`, `chromium`, `locale: "en-US"`, `timezoneId: "UTC"`, `colorScheme: "light"`, `forbidOnly: true`, `trace: "retain-on-failure"`, matches `tests/e2e/*.e2e.ts` and `apps/web/**/*.e2e.ts`. Real-stack smoke runs **without credentials or database**.
- **Property testing (`fast-check@4.9.0`):** Fixed seed **`20261218`** for push-policy tests; used with real Postgres for duplicate/out-of-order billing events and concurrent credit settlement. Formal models deferred.
- **Database testing tiers:** **PGlite** for compatible PR checks; **matching Postgres 18 Docker container** nightly and on compatibility-sensitive PRs; **never** run routine CI/local DB tests against hosted Neon.
- **Hidden acceptance suite:** Deferred; use reviewable requirements-linked acceptance tests.
- **AI defensive evaluations:** **Promptfoo** (`0.128.0` observed) selected as candidate for prompt-injection / defensive input regression evals (dataset & results pending). Prompt-injection defenses are **not yet graded / nothing claimed**.
- **Export fidelity checks:** **`pdf.js` + `pixelmatch`** (**CI only**).
- **Launch browser verification matrix:** **iPhone Safari, Android Chrome, current desktop Chrome, Edge, Firefox, Safari**.
- **Pre-launch usability testing:** **5 guided first-deck sessions** with representative users on real, non-sensitive briefs (observe ≥ 1 substantive edit + export or share; record friction & rework).
- **Recorded baseline caveats:**
  - `@swc/core` pinned at **`1.16.2`** (`1.16.22`/`1.16.31` hit `ERR_SWC_NATIVE_CACHE` on Windows — swc#12442).
  - Linux WSL2 Knip 6.56.2 hits Oxc raw-transfer error; local workaround `KNIP_DISABLE_RAW_TRANSFER=1 pnpm knip`.
  - Baseline moderate audit advisories documented: `qs` (4) and `minimatch` (2) under Stryker tree (mitigated via overrides in `pnpm-workspace.yaml`); `css-what` (3) under `apps/site` (overridden to `8.1.0`).
  - Minimal Ubuntu Linux requires `libatomic1` for Node 26.

---

## 7. UI Quality, Performance Budgets & Authorship Design System

### Exact Lighthouse CI & Bundle Budgets (`config/lighthouserc.cjs`, Phase 1 spec)

- **Collection:** **3 runs**, mobile form factor (`360×800`, `deviceScaleFactor: 2`), simulated throttling (`rttMs: 150`, `throughputKbps: 1638.4`, `cpuSlowdownMultiplier: 4`), `--headless --lang=en-US`.
- **Scores:** Performance **`>= 0.95` (median)**, Accessibility **`1.00` (pessimistic)**, Best Practices **`>= 0.95` (pessimistic)**, SEO **`>= 0.95` (pessimistic, public site only — not `/app`)**.
- **Core Web Vitals:** **LCP `<= 2500 ms`**, **CLS `<= 0.1`**, **TBT `<= 200 ms`** (median).
- **1st-party compressed JS budgets:** **`100 KiB`** public route, **`250 KiB`** workspace entry.
- **Bundle analyzer:** `pnpm bundle:analyze` → `rollup-plugin-visualizer@7.3.0` → `reports/bundle/workspace.html` (outside `dist/`).

### Playwright Visual & Accessibility Gate

- **Viewports:** **`360×800`**, **`768×1024`**, **`1440×900`** CSS px.
- **Modes:** default + `prefers-reduced-motion`.
- **axe-core:** WCAG 2.2 AA, **0 violations**.
- **Screenshots:** zero intentional pixel tolerance initially; **distinct Windows and Linux baselines**; `--update-snapshots=none` in `pnpm test:ui`.

### Authorship Design System (`docs/design.md` — App Chrome Only)

Deck/slide/export content uses deck themes (`--slide-*`, `--slide-chart-1..N`) and **never** follows app Light/Dark mode.

- **Theme:** **`Authorship`**, Light & Dark, default preference **`system`**. Stored via cookie + blocking inline `<head>` script (no FOUC) on `html[data-theme="light|dark"]`.
- **Palette & semantic rules (Light / Dark):**
  - Paper `--background`: `#FAF9F6` / `#161614`; Ink `--foreground` / `--primary`: `#1A1A1A` / `#F2F1ED`.
  - **Amber `--author-ai`**: `#F2A900` / `#F2B21A` (**AI-written/revised ONLY** — never general buttons or warnings; 2px edge `--author-ai-edge` `#B87800` / `#F2B21A`).
  - **Blue `--author-guest`**: `#2F66DE` / `#6C9BFF` (**guest comments/pins ONLY**; `--info` stays neutral gray `#4A4A45` / `#C9C9C2`). Never color alone (`AI` tag, numbered pin + guest name).
  - Magenta snap guide `--guide-line`: `#D6249F` / `#FF6AD0`.
  - App chart colors `--chart-1..6`: Light `#1A1A1A`, **`#475569` (Slate)**, **`#73665C` (Warm Taupe)**, `#1F7A5A`, `#C2410C`, `#6B5B95`; Dark `#F2F1ED`, `#94A3B8`, `#B8A99A`, `#4FC2A0`, `#FF8A5C`, `#B7A6E6`.
  - Presenter/guest stage override: `#0F0F0E` bg / `#F2F1ED` fg.
- **Typography (`@fontsource-variable`):**
  - `--font-sans` & `--font-display`: **`Albert Sans Variable`** + **`Noto Sans Devanagari Variable`** (Hindi) + planned `Noto Sans Arabic Variable`. Preload Latin only; `font-display: swap`.
  - `--font-mono`: **`Geist Mono Variable`** (lazy-loaded). `--font-serif`: **`none`** in Phase 1.
  - Line heights: `1.15 / 1.3 / 1.5 / 1.7`; **raised under `:lang(hi)` to `1.3 / 1.45 / 1.7 / 1.85`**. Tracking forced to `0` on `:lang(hi)` & Arabic.
  - `tabular-nums` on tables, charts, credits, timers, slide numbers.
- **WCAG Contrast & Targets:** Body `>= 4.5:1` AA (core text built to **`7:1` AAA**: `16.53:1` L / `16.03:1` D); UI `>= 3:1`; disabled `>= 2.5:1`; touch targets **`24×24px` min** (WCAG 2.2 AA), **`44×44px`** on touch devices; 200% zoom reflow. Two decorative pairs intentionally `< 3:1` (`--author-ai` on white `2.01:1`, `--ai-border` on elevated `1.89:1` L / `2.54:1` D) — never sole control boundaries.
- **Spacing / Layout / Z-index:** `0/4/8/12/16/24/32/48px`; `--container-max: 72rem` (reading col `44rem`); `--topbar-h: 3.5rem`; `--sidebar-w: 15rem` (collapses `3.5rem` < `lg`); `--inspector-w: 20rem` (bottom sheet < `md`); breakpoints `640/768/1024/1280px`; z-index `base 0, sticky 10, floating 20, dropdown 30, modal 40, toast 50, tooltip 60`.
- **Motion:** `--motion-fast: 120ms`, `--motion-base: 200ms`, `--motion-slow: 320ms`; `<MotionConfig reducedMotion="user">`. **Direct canvas manipulation is never eased or delayed.**
- **RTL:** `<bdi>` / `unicode-bidi: isolate`, `dir="ltr"` on URLs/code/emails/phones/shortcuts, logical CSS/Tailwind properties only, `rtl:-scale-x-100` on directional icons only (never checkmarks/clocks/logos/media/math); physical coordinates kept for 2D canvas handles.
- **Icons (`lucide-react`):** Sizes `14 / 16 / 20 / 24px`, stroke `1.75` (`2` at `14px`).
- **UX Copy:** Sentence case, no exclamation marks, no blame, no raw error codes unless support needs them.

### UI & Frontend Library Decisions Beyond `finalstack.md`

- **Documentation framework:** **`@astrojs/starlight@0.43.3`** with `astro@7.5.2` (override `@astrojs/starlight>@astrojs/mdx: 8.1.6`).
- **Phase 2 component catalog:** Full official **shadcn/ui All Components catalog (66 entries as of 2026-12-19)** using Base UI (`@base-ui/react@1.10.0`).
- **Exact `Button` API:** `data-slot="button"`, `variant`: `default | outline | secondary | ghost | destructive | link`, text `size`: `xs | sm | default | lg`, icon-only `size`: `icon-xs | icon-sm | icon | icon-lg`, default `type="button"`, `nativeButton={false}` for non-button actions, `buttonVariants` on links, `focusableWhenDisabled` for pending actions.
- **Exact `ButtonGroup` API:** `ButtonGroup` (`role="group"`), `ButtonGroupSeparator`, `ButtonGroupText`, `buttonGroupVariants`.
- **React Compiler integration:** `@vitejs/plugin-react@6.3.1` with native **`oxc-transform-react@0.156.0`** path.
- **Chat UI protocol:** **A2UI** for AI-led clarification questions and resolving template/brand-kit lock conflicts before generation.
- **`@ui-sdk/*` (`0.1.0-beta.26`):** Deferred to editor phase (evaluate `createViewport`, `createSelection`, `createLasso`, `createMove`, `createResize`, `createReorder`, `Image Cropper`, `Color Picker`, `Tree`, `Toolbar`, `Resizable`, `createCellRange`, `createGridFocus`, `createConnect` against `react-moveable` — one owner per gesture).
- **`dnd-kit`:** Deferred until a concrete workflow needs it.
- **Localization:** **English-only UI in V1** (typed message dictionaries + `Intl`). Initial deck languages to verify: **`en, hi, es, fr, de`**; RTL deck layouts enabled only after edit/export checks pass.
- **Explicitly rejected UI/editor libraries:** **Redux Toolkit**, **Lexical**, **Chart.js**, **Next.js**, **React Router data mode**, separate mobile UI kit.

---

## 8. Git Workflow, Branch Protection, CI, Hooks, Security & PR Rules

- **Branch promotion model:** Work branches → `stage` → `main` via PR only. **Direct pushes to `main` are blocked locally** (`tooling/security/push-policy.ts` via `.husky/pre-push`) **and on GitHub** (ruleset targeting `main`, empty bypass list, force-push & deletion blocked).
- **Required GitHub checks:** **`Promotion branch`** (rejects PRs to `main` unless `head_ref === stage` from same repo) and **`Source quality`**.
- **PR size limit:** **`< 400` changed lines** of non-generated code.
- **Commit convention:** **Conventional Commits** via `commitlint` + `@commitlint/config-conventional`.
- **AI commit trailer:** `Co-authored-by` or `AI-Assisted` trailer required (`AGENTS.md`).
- **Husky hooks:**
  - `pre-commit`: `gitleaks git --staged --redact=100 --verbose --timeout=120 .`, `lint-staged --hide-unstaged --relative`, staged `pnpm-lock.yaml` extracted to temp dir & scanned with `osv-scanner`.
  - `commit-msg`: `commitlint --edit "$1"`.
  - `pre-push`: `node tooling/security/push-policy.ts` then `pnpm check && pnpm knip && pnpm dup && pnpm deps:check`.
- **Pinned CI security binaries (SHA-256 verified in `.github/workflows/complexity.yml`):**
  - `gitleaks v8.30.1`, `osv-scanner v2.7.0`, `actionlint v1.7.12`, `zizmor v1.33.1`.
  - GitHub Actions pinned to **full commit SHAs** (`actions/checkout`, `pnpm/action-setup`, `actions/setup-node`).
  - Workflow hardening: top-level `permissions: {}`, job `contents: read`, `HUSKY: "0"`, `persist-credentials: false`, `fetch-depth: 0`, timeouts `5m` (`promotion`) / `15m` (`source`).
- **Dependabot (`.github/dependabot.yml`):** Targets **`stage`** (not `main`), **`weekly`** schedule, **`cooldown: default-days: 7`** for both `github-actions` and `npm`.
- **PR verification template (`.github/pull_request_template.md`):** Must record tested commit + PR base, `pnpm verify:local <base>` output, red/green test evidence, changed-file mutation score + surviving mutants reviewed, changed branch coverage, proof moved/replaced tests preserve prior assertions, and unverified items.
- **Protected files (no edit without human reviewer, `AGENTS.md`):** `eslint.config.*`, `biome.json`, `tsconfig*.json`, `vitest.config.*`, `stryker.config.*`, `knip.json`, `.jscpd.json`, `.dependency-cruiser.cjs`, `.github/**`, `CODEOWNERS`, `lefthook.yml`, `tooling/semgrep/**`, `tooling/danger/**`, all thresholds, `infra/**`, destructive migrations.
- **OS verification:** Verify setup on both **native Windows PowerShell** and **Linux** (GitHub Actions runs Linux).
- **Local issue tracker & triage labels:** Specs/tickets live under `.scratch/<feature-slug>/` (`spec.md`, `issues/<NN>-<slug>.md` starting `01`, `Status:` line, `## Comments`). Labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`.
- **Build plan phasing:** **16 build phases (0–15)** mapped to **30 specs (1–30)** (`docs/roadmap.md`). Phase 0 passed `2026-12-16`; Phase 5 = staging scaffold complete; Phase 13 = first product milestone (paid Slides in staging); Phase 15 = launch approval.
- **Dependency review:** No minimum GitHub stars; stars explicitly excluded (`Q53`). Check maintenance, license, security, compatibility, docs, fit.

---

## 9. Runtime, Processes, Local Ports, Hosting & Package Inventory

### Process & Memory Architecture

- **Exactly 2 processes** — **NO 3rd process**, no collaboration service, no Render Redis, no BullMQ, no Azure Container Apps, no 4-process stack:
  1. **Main application (Fastify, Node.js 26 LTS on Render):** **`512 MB`** limit (configurable to raise later).
  2. **Converter (existing Go service, Gogonbutter / DocConv `1.0.0`):** **`512 MB`** separate limit. Endpoint: `https://docconv-pl98.onrender.com`, `POST /v1/convert` (`X-API-Key` secret, `multipart/form-data` with `.html` file part — inline `html=` string misclassified as `txt`).
- **No Python runtime:** Ruff, basedpyright, pytest, FastAPI, and `uv` all removed from the stack (`D-018`).
- **Recorded reference benchmarks (log §3.5):** Chromium print ~330 MB simple, ~434–470 MB 1 hard job, ~616 MB 2 concurrent (exceeds 512 MB); Typst 7.6s / 227 MB hard job.

### Fixed Local Dev Ports & Operating Profile

- Local URLs use **IPv4 `127.0.0.1`**. **Fail fast and report busy port** (no auto-increment, never kill unrelated processes).
  - `apps/site`: port **`4321`** (`/` and `/help`)
  - `apps/web`: port **`5173`** (`/app`)
  - `apps/api`: port **`3000`** (`GET /healthz` → exact HTTP 200 JSON **`{"status":"ok"}`**)
- **`production` is the default operating profile**; local dev selects `local` explicitly.
- **Graceful shutdown:** Stop accepting traffic → drain in-flight requests → close DB pool.
- **Workspace bootstrap & `/healthz`** must succeed with **Postgres absent**.

### Hosting Quota Constraints

- **Neon Free:** **`100 CU-hours / project / month`**, **idle suspend after `5 minutes`**. No per-PR Neon branches in V1. Routine liveness pings are process-only. Idle polling/empty flushes must leave Neon asleep. Short connect/idle timeouts + **1 retry** for transient suspend errors.
- **Render Free:** **`750 free instance-hours / workspace / month`** shared across free services.
- **Env validation:** `@t3-oss/env-core` + Zod.
- **CORS:** Restricted to validated workspace origin.
- **OpenAPI:** Generated as internal build artifact from `@acme/api-contract`; **no public docs route** in Phase 2.
- **24 top-level runtime config keys** (`.scratch/phase-4-api-foundation-and-runtime-configuration/spec.md#configuration-reference`): `config.version`, `product`, `localization`, `artifacts.types`, `imports`, `exporters`, `themes`, `layouts`, `generation.prompts`, `models`, `runtime.limits`, `collaboration.comments`, `share.roles`, `auth`, `storage`, `converter`, `runtime.host`, `rateLimits`, `jobs`, `billing`, `ai`, `media`, `stage`, `observability`. **Invalid config blocks use** (never falls back to defaults). Running jobs & retries pin the published config version recorded at job start.

### Exact Workspace Package Inventory

- **Existing (3):** `@acme/logger`, `@acme/local-stack`, `@acme/example`.
- **Phase 2 additions (8 → 11 total):** `@acme/config`, `@acme/errors`, `@acme/http`, `@acme/api-contract`, `@acme/ids`, `@acme/authz`, `@acme/artifacts`, `@acme/ui`.
- **Later phases (4):** `@acme/db` (Phase 3), `@acme/auth` (Phase 6), `@acme/email` (Phase 7), `@acme/security` (Spec 22).

---

## 10. Database, Identity, Authz, Outbox & Security Rules

- **Database:** Neon **Postgres 18**, Drizzle (`generate` / `migrate`; `push` only on throwaway local branches), `node-postgres` (`pg`), **DB-generated `uuidv7()`** defaults (app-generated UUIDs banned by `ast-grep`).
- **Migrations & RLS:**
  - Additive only (expand and contract across separate deploys).
  - `NOT NULL`, foreign keys, and `CHECK` constraints in first table version.
  - **`CREATE INDEX CONCURRENTLY`**; **Squawk** runs on every migration in CI.
  - Every table with `tenant_id` gets **`ENABLE ROW LEVEL SECURITY`**, **`FORCE ROW LEVEL SECURITY`**, and a policy in the same migration.
  - **Separate migration and limited application DB roles**; RLS tested using the **application role**.
- **Outbox pattern:** Required for DB writes that publish events.
- **Optimistic concurrency:** Every write checks a version; stale AI/autosave edits return version conflicts.
- **No `pgvector` in V1.**
- **`@acme/ids`:** Branded `UserId`, `TenantId`, `OrgId`, `ArtifactId` with runtime **UUIDv7** Zod validators.
- **`@acme/authz`:** Deny-by-default by action + trusted server context; typed internal denial reasons; **identical public unavailable response for private vs missing artifacts**.
- **Webhook raw-body parser:** Enable **only on webhook routes**; verify signatures over raw bytes.
- **Source & upload retention:** Keep referenced originals private; **delete temporary processing copies after `24` hours**.
- **External research privacy:** Keep private source details out of external queries unless exact query is shown to and approved by the owner. Verify processor retention/use terms before real customer data.
- **Moderation & support access:** Guest report → staffed support inbox → audited staff disable; **owners cannot restore staff-disabled guest access** (only authorized staff can). Routine support cannot view private deck content.
- **Operator recovery:** Recovery email **outside** the Slides domain, tested backup MFA, private provider-account inventory outside public repo. After DB restore, **pause checkout & AI until payments & credit holds are reconciled**, and verify revoked links/deleted decks stay unavailable before reopening guest access.

---

## 11. Product, Domain, Billing, AI, Media, Sharing & Export Decisions

### Product Identity & Scope

- **Name:** **`Lectern`** (runtime-configurable display name).
- **V1 scope:** General-purpose, global, **paid-only** **Slides** SaaS for **individual single-owner accounts**. (Docs follows PPTX work; Sheets & Markdown later; PDF is an export, never a type; Design & Sites excluded.)
- **Phase 1 UI:** Public site full page set (`/`, `/features`, `/templates`, `/templates/:slug`, `/pricing`, `/help`, `/help/:slug`, `/contact`, `/legal/{terms,privacy,refunds}`, `/status`, `/changelog`).

### Routes, Chats, Artifacts & Revisions

- **Canonical routes:** `/app`, `/app/create`, `/app/decks`, `/:chatId`, `/:chatId/:artifactId/:contentId`, guest `/:artifactId/:contentId`, `/app/billing/checkout/return`, `/admin/config` (V1).
- **Chat lifecycle:** Persist chat on **first submitted message** (leaving earlier creates nothing). Each artifact has **1 originating chat** (chats hold multiple artifacts). Archiving preserves library routes; **permanent chat delete requires deleting its artifacts first**.
- **Artifact identity:** Type key is **immutable** for artifact lifetime. **`deckPageId` assigned at outline approval** and kept across retries.
- **Duplication:** Opens in a **new chat** with **new artifact ID & new page IDs**, starts private with independent history/comments/analytics.
- **Removed slide link:** Opens **first available slide** with brief explanation.

### Slide Format, Stage, Imports & Exports

- **Slide format (`D-017`):** **JSON index + one restricted-HTML file per slide + shared `theme.css`**. **JSON-only deck format rejected.** Spec 12a precedes generation; Spec 12b follows editor. Deterministic render checks catch clipping/missing assets/overlap — **no numerical quality scores in launch UI**.
- **Stage (`D-030`):** Default **`1920 × 1080 px`**, configurable `4:3` variant.
- **9 Import sources (`D-007`, `D-016`):** Topic/prompt, pasted text (incl. transcripts), PDF (**Xberg** — replaces earlier DocConv OCR assignment), DOCX (**DocConv**; `.doc` separate), PPTX (3 intents: source extraction via DocConv, reusable theme, editable import via **PresentationML**; quiet visual substitution for unsupported objects), XLSX/CSV (DocConv XLSX; CSV separate), website URL, YouTube link (captions/transcript handler TBD), slide screenshot (**DocConv OCR API**).
- **V1 ceilings:** **`500` pages per paginated source**, **`50` slides per deck**.
- **Exports (`D-008`, `D-028`, `D-029`):**
  - Editable **PPTX** (browser **PptxGenJS + JSZip**, whole-slide image last resort **must be disclosed**).
  - Whole-deck **PDF** (**Gogonbutter `POST /v1/convert`**; **Typst fallback ONLY when Gogonbutter is unreachable**, never on validation/render failure).
  - Per-slide **PNG** (rendered from slide HTML).
  - **Standalone offline HTML** (embedded styles/assets).
  - **Share link** with guest comments.
  - **Google Slides export excluded.**

### Sharing, Comments & View Analytics

- **1 active share grant per artifact** in V1 (`D-006`).
- **Manual publish by default**; opt-in **Live updates** toggle (off by default, short delay). Open guest viewers pick up newly published revisions without manual reload in both modes.
- **Private (never sent to guests/guest downloads):** speaker notes, chat history, original uploads, structured citation details. **Visible:** citations written on slides.
- **Owner-disabled link** can be re-enabled by active paid owner (**existing URLs work again**).
- **Comments (`D-012`):** **SSE from main app + polling fallback** (**~1s target** latency, transport & interval configurable, NO third-party realtime vendor). Signed-out guests give **display name**. On republish, comments on removed slides move to **owner-only history**.
- **Guest viewer (`D-035`):** Reads published snapshot from **Cloudflare R2** (**0 Postgres queries** at edge).
- **View analytics:** Opt-in aggregate per artifact, counted in **Upstash Redis**, flushed to **Postgres** (lost flush acceptable).

### Billing & Credit Rules (Dodo Payments, `D-025`, `phase-0-readiness.md`)

- **3 paid tiers** with **identical features** (differ only in allowances/limits), **monthly & annual** intervals, **annual < 12× monthly**, **both grant credits monthly**, plus separate **credit packs**.
- **Draft test catalog (provisional, runtime config):** 20% annual discount, `USD` default + country currency override:
  - `Starter`: `$15`/mo, `$144`/yr, `300` credits/mo
  - `Plus`: `$30`/mo, `$288`/yr, `750` credits/mo
  - `Pro`: `$60`/mo, `$576`/yr, `1,800` credits/mo
- **NO free tier, NO free trial, NO free generation, NO rollover** (not even for purchased credit packs).
- **Pack expiry:** Measured from **purchase date**, independent of subscription renewal.
- **Price protection:** Paid term keeps purchased price/currency/credits; catalog updates apply to new purchases; disclose before renewal.
- **Billable (estimate + owner approval required):** deck generation, AI slide insertion, AI revisions, **Ask Deck** (in V1!).
- **Included under plan limits (no credit charge):** A2UI clarification, source research, outline drafting before **Generate**.
- **Outside credit meter:** manual editing, viewing, ordinary exports.
- **Settlement:** Single Postgres ledger across all artifact types; reserve estimate → settle confirmed usage (release unused); **missing usage report on completed action (or failed action with known provider cost)** → **auto-charge approved estimate** (late reports update internal records only); failed action with **no provider cost** → full release.
- **After paid access expires:** Owner can **view, delete decks, and revoke guest access only**. Editing, owner downloads, exports, publishing updates, AI require active paid access. **Existing guest links survive** until expiry/revocation/deletion.
- **Full refund / payment reversal:** Remove unused credits from that purchase via audited entry; preserve settled charges; recompute access from remaining valid purchases; **no customer debt**.

### AI, Jobs, Models & Media

- **1 active deck-generation job per account** (configurable default).
- **2 configured model roles** (stronger for outline/generation/cloning; lower-cost for rewrites/moderation) + **shared layout/theme instruction caching**. **No model picker in V1.**
- **Built-in web research** (searches beyond supplied URLs; surfaces contradictions; never fabricate citations).
- **Automatic image sourcing:** **Pexels first**; **Unsplash only after production approval** (with attribution + download tracking). ("Pixel" was a typo.)
- **Live sidebar progress** (auto-open artifact panel when writing starts, pending skeletons; **replaced earlier cover-first gate**).
- **Provider outage / spend limit:** Pause new AI actions **before** reserving credits; keep editing/downloads/sharing alive.
- **Editing UX:** Full editing on **phones, tablets, AND desktop/laptop browsers**. Single undo per drag/resize gesture and per AI revision (incl. 1-slide AI insertion). First confirmed checkout routes straight to `/app/create` (pending/failed stay on checkout return).

---

## 12. Pinned & Selected Package Versions Reference

| Package / Tool | Version | State | Notes |
|---|---|---|---|
| Node.js | `26.15.1` LTS | Pinned (`package.json`) | MIT; Linux needs `libatomic1` |
| pnpm | `12.29.0` | Pinned (`package.json`) | MIT; `install.js` lifecycle |
| TypeScript | `7.0.2` | Pinned (`package.json`) | Apache-2.0; sole typechecker |
| Turborepo | `2.11.16` | Pinned (`package.json`) | MIT; `2.11.17` skipped (24h age) |
| `astro` | `7.5.2` | Installed (`apps/site`) | MIT; upstream TS7 decl errors |
| `@astrojs/starlight` | `0.43.3` | Installed (`apps/site`) | MIT; MDX overridden to `8.1.6` |
| `@astrojs/compiler-rs` | `0.6.0` | Pinned (`package.json`) | Rust Astro compiler |
| `@vitejs/plugin-react` + `oxc-transform-react` | `6.3.1` + `0.156.0` | Recorded (`phase-1-toolchain.md`) | Native React Compiler path |
| `oxlint` + `oxlint-tsgolint` | `1.98.0` + `7.0.2009` | Pinned (`package.json`) | Type-aware lint backend |
| `oxfmt` | `0.83.0` | Pinned (`package.json`) | Formatter |
| `oxc-parser` | `0.163.0` | Pinned (`package.json`) | AST checks in `test-policy.ts` |
| `@biomejs/biome` | `2.6.11` | Pinned (`package.json`) | Cognitive complexity + F8 only |
| `@swc/core` | `1.16.2` | Pinned (`package.json`) | `dependency-cruiser` parser (swc#12442) |
| `@ast-grep/cli` | `0.51.4` | Pinned (`package.json`) | Build script disabled |
| `dependency-cruiser` | `18.9.1` | Pinned (`package.json`) | Boundary rules |
| `knip` | `6.56.2` | Pinned (`package.json`) | `minimumReleaseAgeExclude` |
| `jscpd` | `5.4.3` | Pinned (`package.json`) | Threshold `0` |
| `syncpack` | `15.5.0` | Pinned (`package.json`) | Exact external versions |
| `vitest` + `@vitest/coverage-v8` | `5.1.2` | Pinned (`package.json`) | Unit/integration + V8 coverage |
| `@stryker-mutator/{core,vitest-runner}` | `10.1.1` | Pinned (`package.json`) | Full local mutation testing |
| `@playwright/test` | `1.66.0` | Pinned (`package.json`) | E2E + UI checks |
| `@axe-core/playwright` | `4.14.1` | Pinned (`package.json`) | WCAG 2.2 AA |
| `@lhci/cli` | `0.17.0` | Pinned (`package.json`) | Lighthouse CI |
| `fast-check` | `4.9.0` | Pinned (`package.json`) | `5.0.1` skipped (24h age) |
| `@testing-library/{react,dom}` | `16.3.3` / `10.4.2` | Recorded (`phase-1-toolchain.md`) | Component tests |
| `jsdom` | `31.3.0` | Pinned (`package.json`) | Build scripts disabled |
| `husky` / `lint-staged` / `@commitlint/*` | `9.1.7` / `17.7.0` / `21.3.0` | Pinned (`package.json`) | Hooks & commit checks |
| `zod` | `4.6.7` | Pinned (`package.json`) | Boundary schemas |
| `rollup-plugin-visualizer` | `7.3.0` | Recorded (`phase-1-toolchain.md`) | Bundle report |
| `gitleaks` / `osv-scanner` / `actionlint` / `zizmor` | `8.30.1` / `2.7.0` / `1.7.12` / `1.33.1` | Pinned CI downloads | SHA-256 verified |
| **`better-result`** | **`3.0.1`** | Selected (Phase 2) | MIT, `dmmulroy`; replaces `neverthrow` |
| `@orpc/*` | `1.17.4` | Recorded (Phase 2) | Contract/server/client/openapi/zod/tanstack-query |
| `@tanstack/react-query` | `5.108.9` | Recorded (Phase 2) | Server state |
| `ky` | `2.3.0` | Recorded (Phase 2) | `safeFetch` transport |
| `@base-ui/react` | `1.10.0` | Recorded (Phase 2) | shadcn Base UI primitives |
| `lucide-react` | `1.94.0` | Recorded (Phase 2) | Icons |
| `@fontsource-variable/{albert-sans,geist-mono,noto-sans-devanagari}` | `5.3.1` / `5.3.1` / `5.3.2` | Recorded (Phase 2) | Self-hosted variable fonts (OFL-1.1) |
| `class-variance-authority` / `clsx` / `tailwind-merge` | `0.7.1` / `2.1.1` / `3.7.3` | Recorded (Phase 2) | UI styling utilities |
| `storybook` / `@storybook/*` | `11.0.7` | Recorded (Phase 2) | Shared component states/a11y/vitest |
| `@testing-library/user-event` | `14.6.15` | Recorded (Phase 2) | Interaction tests |
| `@ui-sdk/{core,react}` | `0.1.0-beta.26` | Deferred | Evaluate in editor phase |
| `streamdown` / `motion` / `zustand` / `zundo` | `2.8.3` / `15.0.3` / `5.1.0` / `2.3.0` | Deferred | Not installed in Phase 2 |
| `@tanstack/react-virtual` / `@tanstack/hotkeys` | `3.15.4` / `1.0.1` | Deferred | Not installed in Phase 2 |
| `react-moveable` / `react-easy-crop` / `react-dropzone` | `0.56.0` / `6.2.5` / `20.2.3` | Deferred | Not installed in Phase 2 |
| `promptfoo` | `0.128.0` (observed) | Candidate | Defensive AI evals |
| `xberg` | `1.5.5` (observed) | Existing external | PDF ingestion (112 formats, 426 langs) |

---

## 13. Explicitly Excluded & Deferred Items

- **Languages / runtimes / services:** Python runtime (Ruff, basedpyright, pytest, FastAPI, `uv`), 3rd process, real-time collab service (CRDT / Hocuspocus / Yjs), BullMQ, Inngest, Render Redis, Azure Container Apps, 4-process stack, self-hosted Langfuse, self-hosted analytics (Plausible / Umami), Gotenberg container (replaced by Gogonbutter), `pgvector` (V1), per-PR Neon branches (V1).
- **Frameworks / libraries:** Next.js, React Router data mode, Nx, Prettier, `neverthrow`, `tsdown` (for internal packages), `@react-pdf/renderer` (for decks), FFmpeg, Redux Toolkit, Lexical, Chart.js, separate mobile UI kit, `dnd-kit` (until needed).
- **Product features (outside V1):** Docs / Sheets / Markdown / standalone PDF product, Sites, Design artboards, real-time multi-user editing, team seats / shared ownership / org billing, free tier / free trial / free generation / credit rollover / automated 14-day pro-rata refunds, unauthenticated sample-deck demo, native mobile apps, Google Slides export, public REST API / MCP access, browser/Office add-ins, embeddable viewers, MP3/MP4 transcription & playback, narrated MP4 export, meeting recording, Google Drive / Gamma / Tome / live Sheets sync, multi-deck batch generation, brand compliance report, dedicated Sources panel, whole-deck translation command, model picker, per-slide drop-off & individual viewer tracking, slide transitions, numeric quality scores in launch UI, separate hidden acceptance suite, cohort rollout controls, `react-day-picker`, `node-qrcode`, Calendar/Meet/WhatsApp/Instagram/MSG91/Twilio (from generic `finalstack.md`).

---

## 14. Still-Open Decisions (Not Finalized Yet)

1. **Billing & settlement:** Final live markets, currencies, prices, limits, credit pack lifetime; settlement when **failed job cost is unknown** or **owner cancels with missing usage**.
2. **AI & media providers:** Web search provider (Tavily / Brave / Serper candidates); generated-image provider & usage reporting; Promptfoo evaluation dataset.
3. **Ingestion & formats:** Restricted HTML/CSS allowlist (`spec 12a`), layout check thresholds (`spec 12b`), CSV & YouTube caption handlers, legacy `.doc`/`.potx`/chart/SmartArt/animation PPTX support, optional side-by-side screenshot vs editable reconstruction, authenticated DocConv OCR contract, Gogonbutter outage classification for Typst fallback.
4. **Operations & runtime:** Post-final-reference data/backup retention duration, Upstash progress TTL, SSE heartbeat/cadence/stream limits, autosave strategy, Render plan & probe cadence, incident owners & response targets, launch budgets, `status` page hosting, `/app/billing/invoices` (app vs provider link).
5. **Reconciliation items to clean up:** Update stale Phase 1 spec references (`Radix`/`Phosphor`, Node `26.15.0`), `SLIDES.md` (`1280×720`, 3 exports), `ui-research.md` (`zundo` vs `Immer patches`), and Spec 2 metric omission vs §21 Q74.
