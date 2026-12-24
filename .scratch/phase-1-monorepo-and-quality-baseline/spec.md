[Phase decisions](decisions.md) · [Roadmap](../../docs/roadmap.md)

# Phase 1 — Monorepo and quality baseline

Status: done

Specification only · 2026-12-17 · Build phase 1 · Phase-limited portions of specifications 1, 16 and 17

## Phase work

See the [Phase 1 specification](#phase-1-monorepo-and-quality-baseline) for the approved toolchain, verification platforms and quality rules.

1. Create the pnpm/Turborepo workspace, pin the adopted Node.js, TypeScript and pnpm versions, and commit one lockfile. Define public entry points for buildless shared packages.
2. Create the Astro/Starlight public and help entry point in `apps/site`, the Vite/React workspace shell in the agreed `apps/web`, and the Fastify service in `apps/api`. Astro also owns the guest viewer at the Cloudflare edge. Start the local apps with real entry pages and a process-status response.
3. Establish strict TypeScript, Oxfmt and type-aware Oxlint, then wire the repository commands, import and dependency checks, and local hooks. Run the source checks before push and in pull request CI with a frozen install. Run full Stryker and diff branch coverage locally and record the results in the pull request.
4. Document setup, local URLs, build and start commands, debugging, review and verification. Use the scaffold spec for the package and service boundaries.

## Problem Statement

Slides has a detailed launch plan and some working quality tooling, but a contributor cannot yet reproduce a complete local application from a clean checkout. The public site, help center, workspace shell and API still need a consistent workspace, build graph, startup lifecycle and browser acceptance test. Several required root commands do not exist. Existing evidence proves individual tooling behaviors, not completion of Phase 1.

The supplied SaaS stack is intentionally broad. Installing everything immediately would introduce unrelated services, duplicate responsibilities and conflict with accepted Slides decisions. Quietly omitting tools would also fail the requirement. Contributors need a complete, explicit disposition for the catalog, strict enforcement contracts, and a clear separation between tools required now and retained for subsequent features.

The baseline must make defects visible before promotion: invalid imports, unsafe typing, dead code, duplication, untested behavior, weakened tests, credentials, vulnerable dependencies, inaccessible UI and inconsistent configuration. The same declared policies must apply locally and in the applicable automated gates. A passing command must mean it checked the intended source, rather than accidentally checking an empty scope.

## Solution

Specify one pnpm/Turborepo workspace with three real local applications, buildless shared TypeScript packages, explicit dependency boundaries and reproducible development and production builds. Preserve Astro/Starlight for public content and help, Vite/React for the workspace, and Fastify for the API. Prove the baseline using built applications through a real browser and the actual API process, without hosted credentials or a database.

Establish strict formatting, linting, independent TypeScript checking, structural policies, dependency inspection, meaningful tests, local coverage and mutation evidence, UI audits, hooks and fast source CI. Retain the approved Slides architecture and publish an exhaustive stack disposition with reasons and activation phases. Future feature dependencies are requirements for their owning phases, not permission to implement those features during Phase 1.

This document is the detailed local tracker specification. It extends the approved Phase 1 record without declaring the baseline implemented. Existing decisions remain authoritative where noted; additional requirements synthesized from this request are specified targets and have no execution grade until verified.

## User Stories

1. As a contributor, I want one frozen dependency graph, so that installation is reproducible.
2. As a contributor, I want exact runtime and package-manager requirements, so that local and CI results are comparable.
3. As a Windows contributor, I want commands that work in native PowerShell, so that I do not need an undocumented Unix environment.
4. As a Linux contributor, I want the same setup contract, so that portability is demonstrated.
5. As a contributor, I want one development command, so that I can start all three applications together.
6. As a contributor, I want fixed ports and useful port-conflict errors, so that I always know which app I opened.
7. As a contributor, I want startup failure to stop sibling processes, so that broken startups do not leave orphan services.
8. As a contributor, I want clean shutdown, so that I can restart the stack without stale ports.
9. As a contributor, I want production builds to start independently of development servers, so that the browser smoke tests verify deployable output.
10. As a site visitor, I want the home page to render meaningful HTML, so that the public entry point works before JavaScript hydration.
11. As a visitor seeking help, I want a working help entry point, so that navigation reaches usable documentation.
12. As a workspace visitor, I want the application shell to load directly and after refresh, so that routing is reliable.
13. As an operator, I want a process-only health response, so that liveness does not wake Neon or contact providers.
14. As a frontend contributor, I want Astro and application routing ownership to be explicit, so that route handlers do not overlap.
15. As a package author, I want one public package entry, so that consumers do not couple to private internals.
16. As a reviewer, I want illegal imports rejected automatically, so that architecture does not depend on memory.
17. As a contributor, I want shared code tested through its public behavior, so that refactoring remains possible.
18. As a contributor, I want strict typing and type-aware linting, so that invalid operations fail before runtime.
19. As a contributor, I want independent typechecking, so that formatting or transpilation cannot be mistaken for type safety.
20. As a reviewer, I want bounded complexity, size and nesting, so that changes remain reviewable.
21. As a reviewer, I want unused code and dependencies rejected, so that abandoned implementations do not accumulate.
22. As a contributor, I want duplicate code rejected, so that shared behavior has one owner.
23. As a tester, I want requirement-derived tests to fail before a behavior is implemented, so that the tests demonstrate the requirement.
24. As a tester, I want the real local stack exercised, so that app-internal mocks cannot hide integration failures.
25. As a tester, I want deterministic fixtures, clocks and IDs, so that failures can be reproduced.
26. As a reviewer, I want changed-branch coverage and changed-file mutation evidence, so that added behavior has meaningful protection.
27. As a reviewer, I want skipped, focused, empty and tautological tests rejected, so that a green suite remains credible.
28. As a reviewer, I want test removals and assertion changes explained, so that stronger replacements can be distinguished from weakening.
29. As a security reviewer, I want secrets and dependency vulnerabilities checked, so that preventable issues block promotion.
30. As a contributor, I want one declared config owner per changeable behavior, so that UI and API policy cannot drift.
31. As an operator, I want deployment settings, secrets and runtime business settings distinguished, so that publishing business settings does not require rebuilding the product.
32. As a keyboard user, I want the baseline pages to have usable navigation and visible focus, so that I can reach their actual actions.
33. As a user of assistive technology, I want semantic headings, names and landmarks, so that the shells are understandable.
34. As a phone user, I want baseline pages to fit narrow screens, so that essential content remains usable.
35. As a reviewer, I want deterministic screenshots and measured performance gates, so that visual or loading regressions are reviewable.
36. As a shared-component author, I want Storybook interaction and accessibility checks when components arrive, so that their states have a repeatable workflow.
37. As a developer investigating a slow page, I want bundle and runtime diagnostics, so that optimization follows evidence.
38. As a maintainer, I want hooks and CI to consume the same policies, so that a different invocation cannot quietly weaken enforcement.
39. As a maintainer, I want promotion from stage through a pull request, so that main receives reviewed work.
40. As a maintainer, I want local and hosted enforcement distinguished, so that a missing remote is not reported as protected GitHub branches.
41. As a project owner, I want every stack tool accounted for, so that exclusions and deferrals are visible.
42. As a project owner, I want FFmpeg excluded, so that the project does not acquire unwanted media processing.
43. As an AI feature author, I want Mastra and AI SDK retained with bounded tools and usage, so that later AI work follows the selected architecture.
44. As an operator, I want error, product, log and AI telemetry ownership separated, so that future instrumentation stays understandable and avoids duplication.
45. As a reviewer, I want a precise completion checklist and evidence tied to a revision, so that planning cannot be confused with implementation.
46. As the project owner, I want this work limited to specification, so that application and infrastructure changes wait for a later implementation request.

## Implementation Decisions

### 1. Authority, scope and decision handling

**P1-SCOPE-01.** This phase delivers the runnable local monorepo and quality baseline. It does not deliver the entire specification numbered 1 in the overall plan. That specification spans phases 1–5; database, storage, typed application API integration, runtime configuration administration and staging remain in their scheduled phases.

**P1-SCOPE-02.** Preserve the approved Phase 1 startup, branch and A/C/F contracts. The latest request requires full stack accounting and strict relevant tooling; it does not explicitly reverse the previously approved Slides exceptions. Show those exceptions in the disposition ledger. Do not silently replace TanStack Router, add Inngest or mandate Langfuse.

**P1-SCOPE-03.** The baseline has meaningful home, help and workspace entry screens. They must describe only existing baseline capabilities. Do not present generated Decks, invented analytics, fake billing, simulated AI responses, inert action buttons or future-feature teasers as working product behavior. Useful baseline content and navigation are allowed; hardcoded sample business records are not.

**P1-SCOPE-04.** Build only packages that have an actual Phase 1 consumer and purpose. Record future shared responsibilities without empty implementations, pass-through services, unused exports or fabricated domain tables. A type-only contract is legitimate when consumed; an unused future package is not completion evidence.

### 2. Workspace, versions and dependency adoption

**P1-WORK-01.** Use TypeScript for first-party web/API/tooling code, Node.js for the backend, pnpm workspaces for dependencies and Turborepo for task dependencies and caching. Keep a single root lockfile. All workspace roots are private unless a separately reviewed publication requirement exists. Internal dependencies use workspace resolution and each dependency has one exact selected external version across the workspace.

**P1-WORK-02.** Preserve the recorded targets: Node.js 26.15.0, pnpm 12.29.0 and TypeScript 7.0.2. These are approved targets, not a claim that this specification verified availability or compatibility. The machine inspected for this task reports Node.js 26.13.1 and pnpm 12.29.0. Implementation must verify the selected releases, installation integrity and compatibility on Windows and Linux. Do not substitute a version silently or declare the approved runtime verified using this machine's different Node version.

**P1-WORK-03.** Record exact selected versions for Astro, Starlight, Vite, React, Fastify, Turbo and every formatter, linter, compiler integration and test plugin before implementation locks them. Record peer ranges, operating-system support, Node requirements and relevant license terms. Incompatible pins are an explicit blocker requiring a reviewed decision, not a reason to install a second compiler or disable checks.

**P1-WORK-04.** Frozen installs must not modify manifests or the lockfile. Do not use unbounded latest versions, alternate package managers, a second lockfile, automatic lock regeneration or undeclared install-time downloads. Review lifecycle scripts and permit only required scripts explicitly. Cache package downloads by platform and lockfile; do not share incompatible native artifacts between Windows and Linux.

**P1-WORK-05.** This specification approves scope, not package installation. The repository's package-specific approval requirement still applies to dependencies not already approved: identify the exact package, purpose, maintainers, latest release checked, license, advisories and install scripts before adding it. A catalog tool name is not an approved package version.

**P1-WORK-06.** Development and production entry points must resolve internal source packages consistently. Bundlers consume public source exports; the API production bundle must include or otherwise correctly resolve its workspace dependencies. Starting the built API must not depend on a development TypeScript loader, undeclared path aliases or an accidentally running Vite server. Do not emit compiled output into source directories.

### 3. Applications, routing and lifecycle

| Application | Technology and responsibility | Local contract |
|---|---|---|
| Public site/help | Astro and Starlight; HTML-first content and public navigation | Port 4321; home `/`; help `/help` |
| Workspace | Vite and React; adopted TanStack Router for route ownership and error boundaries | Port 5173; `/app` loads and reloads |
| API | Fastify on Node; bounded process lifecycle | Port 3000; `GET /healthz` |

**P1-APP-01.** All ports are fixed local defaults, declared once in development configuration and reused by startup, docs and tests. Do not auto-increment a busy port. Report the conflicting application and port, exit nonzero and clean up only child processes started by the current invocation. Never kill an unrelated process to make a test pass.

**P1-APP-02.** The development command starts all three applications and streams useful attributed diagnostics. Failure to bind, validate required local settings or start an application terminates the group with a failing exit status. Interrupting the parent drains and stops its children. Startup and shutdown have explicit deadlines and report timeout failures rather than hanging.

**P1-APP-03.** A production-start workflow starts freshly built outputs. It must not reuse an existing local server as proof. Health-based readiness replaces fixed sleeps. Readiness checks have bounded retries and deadlines. Teardown runs after both passing and failing tests and releases the three ports.

**P1-APP-04.** Health returns HTTP 200, JSON content type and exactly `{"status":"ok"}` when the API is accepting requests. It reports process liveness only. It must not query Postgres, Redis, the converter, auth, model providers, billing or telemetry destinations. Database readiness will be a separately authorized diagnostic when the data layer exists.

**P1-APP-05.** Home, help and workspace routes have semantic page headings, route-appropriate titles, useful content and working links among the actual baseline surfaces. Direct navigation and refresh preserve the intended route. Unknown application routes produce an understandable not-found state; errors have a recoverable error state without leaking stack traces or secrets. A catch-all must not mask missing assets as a successful HTML page.

**P1-APP-06.** Astro retains ownership of future guest routes at the Cloudflare edge. No share grant or guest Deck is required in this phase. No customer signup, session emulation or authorization bypass is needed to open the non-sensitive baseline shell. When private operations arrive, they must use actual shared authorization before handling private data.

**P1-APP-07.** The deployed architecture remains two long-lived application execution processes: the main Render API and the existing separate Go converter, each under its approved allocation. Local dev servers, test processes and build tools do not become production services. Playwright's test browser is not production Chromium. No worker service, local Langfuse server or media processor is introduced by this baseline.

### 4. Package architecture and responsibilities

**P1-BOUND-01.** Apps may import shared packages and approved external libraries, but never another app. Packages never import apps. Cross-package imports use public package root exports; private internals cannot be reached through relative traversal, deep subpaths, aliases, dynamic imports or re-export chains. Internal relative TypeScript source imports use explicit extensions. Do not introduce TypeScript path aliases.

**P1-BOUND-02.** Each package has one public root entry and private implementation and tests. Browser, Node and edge dependency conditions are explicit. Browser and edge code cannot transitively import Node-only persistence, server secrets, backend auth verification or billing SDKs. The API must not import browser DOM code. Type-only imports are included in architectural policy where they can create coupling.

**P1-BOUND-03.** Preserve the single-owner boundaries: logger for Pino/redaction; HTTP for ky and bounded provider requests; errors for typed Result/error vocabulary; config for validated settings access; IDs for branded internal identities; auth for Clerk/session integration; authz for permission policy; database for tenant-aware Drizzle/pg; rate-limit for Upstash enforcement; API contract for oRPC/Zod; UI for shared components. Additional email, security and storage responsibilities are created at first real use. Do not duplicate them in apps.

**P1-BOUND-04.** Dependency-cruiser must reject app-to-app, package-to-app, private-entry, cyclic, unresolved and incompatible runtime imports. Test-only dependencies must not enter production code. Import resolution must understand package exports and buildless source packages; disabling resolution is not acceptable proof.

**P1-BOUND-05.** The baseline can use the logger if required by Fastify startup. Its purposeful behavior must be tested. Other Phase 2 boundaries are retained requirements, not empty packages to create now. The later typed browser-to-API request is separate from the Phase 1 direct health smoke.

### 5. Whole-project configuration discipline

**P1-CONFIG-01.** Distinguish three setting classes. Engineering settings describe compiler, lint, tests, budgets and build behavior and are version-controlled and reviewed. Deployment/environment settings describe ports, origins, endpoints and server secrets and are validated before use. Runtime business settings describe branding, navigation, supported capabilities, themes, plans, allowances, workflows, provider selection and localization and ultimately resolve from the approved versioned runtime store.

**P1-CONFIG-02.** Every setting has one owner, schema, visibility classification, validation behavior and consumer list. Every boundary read validates using Zod where runtime values enter. Use the adopted env-core integration when the shared environment module lands. Browser-visible configuration is an explicit public projection; do not spread an entire server environment or settings object into a frontend bundle.

**P1-CONFIG-03.** A development port is a deployment setting, not runtime business policy. A compiler threshold is reviewed engineering policy, not a customer-editable setting. Security invariants, sanitizer implementation and handler code remain reviewed code. Runtime configuration selects supported registered capabilities; it does not evaluate arbitrary executable handlers or dynamically bypass permissions.

**P1-CONFIG-04.** Structural checks reject direct environment reads outside approved per-application validation/bootstrap modules and reject provider SDKs outside their owning boundaries. Check Node environment access, frontend environment access, computed access where resolvable and configuration literals in relevant business-policy positions. Explicitly enumerate supported syntactic forms. Static checks cannot establish the intent of every string; code review and propagation tests cover the remaining semantics.

**P1-CONFIG-05.** Invalid required configuration must stop the operation with a typed, redacted diagnostic. No silent fallback to a permissive policy or success-shaped default. An explicit documented development value may be supplied at bootstrap; it is not a substitute for the future runtime settings store. Phase 1 neither introduces a static plans catalog as the permanent business source nor claims admin publication works.

**P1-CONFIG-06.** Phases 2 and 4 must provide versioned access, authorization, audit, atomic publication/rollback and cache invalidation. Jobs introduced in Phase 11 retain their start version across retries; new jobs see newly published settings. An admin edit must affect the applicable public UI, application and backend enforcement without rebuilding. Those are retained acceptance obligations, not Phase 1 implementation work.

### 6. Strict compiler, formatter and lint policy

**P1-TYPE-01.** TypeScript 7 is the sole typechecker. Transpilation, a successful bundle and type-aware linting do not replace it. Check all executable first-party TypeScript, tests, tooling and consumed type contracts using the appropriate browser, Node or edge libraries. Keep runtime environments separate rather than enabling every global everywhere.

| Required compiler setting | Target |
|---|---|
| `strict` | true |
| `noUncheckedIndexedAccess` | true |
| `exactOptionalPropertyTypes` | true |
| `noImplicitOverride` | true |
| `noImplicitReturns` | true |
| `noFallthroughCasesInSwitch` | true |
| `noPropertyAccessFromIndexSignature` | true |
| `noUnusedLocals` and `noUnusedParameters` | true |
| `verbatimModuleSyntax` | true |
| `isolatedModules` | true |
| `erasableSyntaxOnly` | true |
| `forceConsistentCasingInFileNames` | true |
| `allowUnreachableCode` and `allowUnusedLabels` | false |
| `skipLibCheck` | false; report upstream compatibility defects |
| `noEmit` for checking | true; app production output belongs to its build tool |

**P1-TYPE-02.** Module mode, module resolution, source-extension support, JSX and library targets must match each consumer and be verified together. Do not copy incompatible compiler options into one universal configuration. Prohibit explicit or implicit unsafe `any`, double assertions through unknown, unchecked non-null assertions used to evade validation and suppression directives without the repository-required linked issue. Narrow unknown input through validation.

**P1-TYPE-03.** Astro templates remain thin; move executable logic into checked TypeScript. Build and real-browser tests cover templates under the approved TypeScript 7 compatibility exception. Record this coverage limitation explicitly. Do not install a second TypeScript version or claim template-level static guarantees that the selected tools cannot provide.

**P1-LINT-01.** Oxfmt owns formatting through shared declared configuration. A format-check command is read-only; formatting changes happen through an explicit write command. Cover supported source/config/prose formats deliberately and report unsupported formats. Do not add Prettier as a fallback. Preserve reproducible encoding and line endings across Windows and Linux.

**P1-LINT-02.** Oxlint with its compatible type-aware backend owns general and semantic linting. Activate correctness, unsafe type use, promises, async handling, exhaustive decisions, React hooks and relevant accessibility rules supported by the chosen version. Every enabled rule and exception is explicit and checkable. Warnings fail the gate; do not pass a relaxed maximum-warnings option.

**P1-LINT-03.** Retain the existing narrow Biome cognitive-complexity and test-focus responsibilities. It is an explicit already-present tool exception, not a second formatter or general lint stack. The parser-based project policies supplement Oxlint for rules it cannot express. Unsupported rule names or syntax must cause an actionable failure, not be ignored.

### 7. Complexity, dead code, duplication and structural rules

| ID | Enforced rule | Boundary | Gate behavior |
|---|---|---:|---|
| A1 | Cyclomatic complexity per function | maximum 10 | error |
| A2 | Cognitive complexity per function | maximum 15 | error |
| A3 | Complete function physical lines | maximum 40 | error |
| A4 | Complete source-file physical lines | maximum 300 | error |
| A5 | Code-block nesting | maximum 3 | error |
| A6 | Function parameters | maximum 4 | warning that fails the gate |

**P1-POLICY-01.** Preserve current metric semantics and use Oxlint for A1/A3/A5/A6, Biome for A2 and physical line counting for A4. Include comments and blanks in physical counts. Measure the entire Astro source for the file limit. Include tests and tooling, not just production applications. Exclude dependencies, build/generated output, lockfiles and prose documents. A long specification is not a source-file size violation.

**P1-POLICY-02.** Knip rejects unused files, exports and dependencies using real workspace and framework entry points. TypeScript rejects unused locals and parameters. Structural policies reject disabled code hidden in comments, unreachable code, leftover debugging, abandoned replacements and code with no current purpose. Explicit user-facing browser printing remains permitted; leftover console output, print debugging and debugger statements do not.

**P1-POLICY-03.** A replacement that leaves the old implementation with zero references must remove it. Do not satisfy dead-code checks with artificial calls, broad entry patterns, ignored dependencies, dummy exports or tests whose only purpose is keeping unused code alive. Comment parsing must distinguish executable-looking disabled code from legitimate prose, examples and license text.

**P1-POLICY-04.** jscpd uses its default block size and fails on any detected duplicate block in scoped first-party source. Do not increase the block threshold, raise tolerated duplication, exclude newly failing source or reformat clones to evade detection. Record exact scanner version and effective defaults. Generated output exclusions must be narrow and demonstrably generated.

**P1-POLICY-05.** ast-grep and parser checks enforce precise banned patterns: direct outbound fetch/axios/got outside the HTTP owner; scattered environment access; application-generated database UUIDs; unsafe assertions; unauthorized suppressions; test-only environment branching; focused/skipped tests; and raw provider/data imports outside their owners. Do not reject legitimate secure random generation merely because database UUID generation is forbidden.

**P1-POLICY-06.** syncpack enforces one selected version per external dependency and consistent workspace protocols. Dependency-cruiser enforces direction and cycles. Dependency analysis must include dynamic imports and test configuration entry points where supported. A parser or resolver failure is a failure, never a clean report with zero analyzed files.

### 8. Root command and task contracts

The names below are the required public contributor interface. They describe future behavior; only commands identified in the current-state record exist today.

| Command | Required behavior | Cache/side-effect rule |
|---|---|---|
| `pnpm install --frozen-lockfile` | reproduce approved graph without lock changes | install only; reviewed lifecycle scripts |
| `pnpm dev` | start all three actual development apps on fixed ports | persistent, never task-cached |
| `pnpm build` | build apps in dependency order | cache declared outputs and configuration inputs |
| `pnpm start` | start built apps for local production smoke | persistent, never task-cached |
| `pnpm format:check` | verify supported files using Oxfmt | read-only |
| `pnpm format` | explicitly apply Oxfmt | write only when requested |
| `pnpm lint` | general and type-aware Oxlint with zero warnings | deterministic inputs |
| `pnpm typecheck` | independent strict TypeScript 7 checks | never inferred from lint success |
| `pnpm quality` | A/C/F and structural policy checks | same rules in hooks and CI |
| `pnpm check` | formatting, lint, typecheck, policy and applicable unit/integration checks | fail if an expected task is missing |
| `pnpm test:quality` | behavior tests of the guardrail tools | preserve the existing public command |
| `pnpm test:e2e` | build/start/verify/stop three real local apps in Chromium | isolated run; no reuse, credentials or DB |
| `pnpm test:coverage` | real local first-party coverage, machine-readable and review reports | include unimported executable source |
| `pnpm test:mutation` | full first-party mutation plan using Stryker/Vitest | local; no success from cached partial reports |
| `pnpm verify:local <base>` | validate revision/base, run full local evidence, calculate diff metrics | clean committed tree and actual base required |
| `pnpm knip` | reject dead files, exports and dependencies | root/framework entries checked |
| `pnpm dup` | reject duplicate blocks using jscpd | zero tolerated detected duplication |
| `pnpm deps:check` | version consistency, dependency direction and cycles | full workspace graph |
| `pnpm security:check` | gitleaks and OSV-Scanner with reviewable reports | current relevant scan data required |
| `pnpm workflows:check` | actionlint and zizmor over Actions definitions | source checks only; no deployment |
| `pnpm test:ui` | affected-route axe, visual/responsive and Lighthouse CI gates | built pages; local evidence |

**P1-TASK-01.** Turbo's graph declares actual upstream dependencies and build outputs. Shared source changes invalidate consuming app tasks. Runtime/configuration inputs that affect output participate in keys without writing secrets into reports or remote caches. Do not cache servers, mutations, destructive resets, provider calls or evidence as if they were deterministic build artifacts. Remote caching is optional and needs explicit privacy/access review.

**P1-TASK-02.** During bootstrap and the closing Phase 1 review, checks cover the full first-party scope. Later affected-package selection uses the actual merge base and dependency graph, including reverse consumers. Root/tooling/config changes trigger all relevant consumers. Missing bases or an unborn repository cannot silently produce an empty affected set; fail with instructions or run the full applicable checks.

**P1-TASK-03.** Avoid recursive command composition and accidentally starting tests in watch mode. Local wrappers must preserve subprocess failure codes and stop on failed gates. Reports include scope and analyzed-file/test counts. An empty scope is allowed only for a capability that genuinely has no consumer, with an explicit reason; it is not a pass for a required Phase 1 application.

### 9. Test quality, coverage and mutation

| ID | Required contract |
|---|---|
| F1 | Every first-party executable source has a matching behavior test; generated and purely type-only declarations are excluded |
| F2 | Tests assert actual behavior; no zero-assertion or tautological tests |
| F3 | No snapshot-only tests and no mocking the behavior under test |
| F4 | At least 90% mutation score for changed source files, derived from a full local report |
| F5 | At least 90% changed-branch coverage when changed branches exist |
| F6 | New/changed behavior has red evidence on old code and green evidence on new code |
| F7 | Requirement-derived test-first chronology is reviewed; missing chronology produces an explicit warning |
| F8 | No focused/skipped tests, concealed assertion deletion or weakening to hide defects |

**P1-TEST-01.** A matching test must exercise observable behavior of its corresponding executable source, directly or through its highest meaningful entry. A filename match or smoke import alone is insufficient. Match TypeScript/TSX and executable tooling consistently; Astro entry sources have corresponding TypeScript tests. Do not enforce an infinite chain of tests for test files. Keep package tests private and discoverable by the runner.

**P1-TEST-02.** Use Vitest for unit/integration behavior and Testing Library for actual rendered component interactions. Use fast-check for invariants where input variation matters, such as policy boundaries, ref parsing and diff interpretation. Pin/report seeds and replay paths. Do not use randomness, live network state or real elapsed time as an assertion input. Use injected clocks/ID generators for business behavior and bounded readiness polling for real-process orchestration.

**P1-TEST-03.** Do not mock any module from this repository. Third-party network behavior may be controlled only through approved fakes at the external boundary. MSW may implement those third-party fakes; it must not intercept the local Slides API to make the real-stack journey pass. No production logic may branch on test environment flags.

**P1-TEST-04.** Coverage enumerates all applicable executable source, including files no test imports. Diff branch coverage includes branches whose condition or body intersects changed lines, as already approved. A diff with no changed branches is reported as not applicable with a zero denominator, never as fabricated 100% evidence. File deletion, rename, Windows paths and missing reports are handled explicitly and tested.

**P1-TEST-05.** Execute the full local Stryker plan across first-party apps, packages and executable tooling. Include all relevant first-party test suites in the plan. Do not replace it with a changed-file-only mutation invocation. Derive changed-file scores from the complete report. Retain existing global threshold governance and require the changed-file 90% minimum; do not invent a lower global threshold to pass.

**P1-TEST-06.** Score with documented Stryker mutant statuses, retain no-coverage mutants in the appropriate denominator and distinguish killed, survived, timeout, invalid and ignored results. Surface survivors and ignored/invalid counts. No mutants is an explicit applicability result, not proof of effectiveness. Investigate suspicious timeouts and unsupported mutation coverage; do not hide unmutated Astro templates behind an aggregate score. Tool support gaps require recorded coverage and review, not silent exclusion.

**P1-TEST-07.** Local evidence identifies the clean tested commit, comparison base SHA, tool versions, environment, source scope, test count, red/green outputs, full coverage and mutation reports, changed-file and changed-branch results and reviewed survivors. Changing the tested source invalidates evidence. Dirty or uncommitted code and missing Git bases block PR-scored evidence; the current unborn repository cannot generate a credible PR diff score.

**P1-TEST-08.** Automated structural policies detect objective hazards. Determining whether a replacement assertion is stronger or a survivor is equivalent requires human review with a written rationale. Test relocation must preserve assertions. Do not claim a syntax scan proves every test meaningful or every removal harmless.

### 10. Frontend and UI quality baseline

**P1-UI-01.** Apply the catalog's UI guardrails to the actual Phase 1 pages. Use Tailwind v4 styling and declared tokens when shell styling is introduced. Reuse shadcn/Radix primitives when a real control needs them; do not create unused dialogs or a full design system simply to install packages. Phosphor supplies needed icons. Later shared component behavior belongs to Phase 2.

**P1-UI-02.** Route entry pages must have one clear primary heading, semantic landmarks, accessible link/button names, valid heading structure, meaningful document titles, visible focus and keyboard-operable actions. Avoid unnecessary motion and respect reduced-motion preferences. An icon-only action requires a name. No action depends only on color or hover. Do not introduce inaccessible custom controls in a supposedly minimal shell.

**P1-UI-03.** Configure Playwright against the three built applications. Baseline responsive samples are 360×800, 768×1024 and 1440×900 CSS pixels. Include default and reduced-motion cases and any theme actually exposed. Check horizontal overflow, readable content, reachable navigation and controls, keyboard order and focus restoration for real interactions. Do not claim phone editor support from shell emulation.

**P1-UI-04.** Use axe-core through its Playwright integration on each baseline route and on newly introduced interaction states. Target WCAG 2.2 AA for applicable rules, including earlier A/AA rule sets. Fail every applicable violation rather than passing known moderate or minor violations silently. Exclusions require a reviewed issue, owner and bounded scope. Automated scans complement manual keyboard/focus review and later screen-reader checks.

**P1-UI-05.** Use deterministic screenshot assertions for the important baseline route/viewport states. Fix fonts, timezone, locale, color scheme, animations and content. Keep browser/OS versions stable for approved baselines. Review initial images; do not auto-accept them because no baseline exists. Start with zero intentional pixel tolerance in a controlled environment; any necessary antialiasing tolerance must be justified with recorded evidence and reviewed configuration, not a blanket large threshold. Keep Windows and Linux raster baselines distinct where required.

**P1-UI-06.** Lighthouse CI audits built home, help and workspace entry routes using a fixed local profile. Initial specification targets for these simple shells are performance ≥0.95, accessibility 1.00 and best practices ≥0.95; public home/help SEO ≥0.95. Run three samples and gate the median performance score; correctness/accessibility findings must not be averaged away. Private application indexing follows its intended noindex policy, so do not require a public SEO score from `/app`.

**P1-UI-07.** For the same baseline profile, start with LCP ≤2.5 seconds, CLS ≤0.1 and TBT ≤200 milliseconds. These are proposed engineering budgets for the local shell audit, not measured project results or a guarantee of field INP. Record device/network throttling, tool versions and all samples. Initial compressed first-party JavaScript budgets are 100 KiB per public route and 250 KiB for the workspace entry; third-party and total transfer sizes are also reported so they cannot be hidden by classification. Owner review of initial protected budget configuration is required before enforcement is called approved.

**P1-UI-08.** UI gates run locally and evidence accompanies affected changes under the approved local-test model. Fast source CI validates their configuration and scope; Phase 1 does not silently move the full browser suite into required hosted CI. Phase 5/15 own later staging/launch scheduling. Excluding a changed UI route from audit selection is a failing policy condition.

**P1-UI-09.** Storybook with the React/Vite framework, play interactions, addon-vitest and addon-a11y activates with the first shared React components in Phase 2. Cover each meaningful loading, empty, error, success, disabled, focus and validation state that the component actually supports. Do not add Storybook-only production behavior or snapshot-only tests. Story files are deliberate tooling entries, not indiscriminate dead-code exclusions.

**P1-UI-10.** Retain React Compiler and the compatible Rolldown/Babel integration, subject to selected React/Vite compatibility. Enable them when the verified toolchain supports them and record the build evidence. Use the bundle visualizer for initial entry analysis and regressions; use Chrome DevTools Performance for diagnosed rendering issues. Field performance uses existing Sentry/PostHog capabilities first; add web-vitals only for a documented measurement gap after launch.

### 11. Hooks, source CI, security and promotion

**P1-CI-01.** Keep the approved local-test/fast-CI split. Local acceptance runs Vitest, real-stack smoke, UI audits, full Stryker and diff coverage. Hosted pull-request checks enforce promotion origin and fast source integrity. The closing Phase 1 review requires both source CI evidence and locally recorded behavioral evidence; CI success alone does not prove tests or mutation passed.

**P1-CI-02.** Husky owns hooks. lint-staged runs the relevant read-only staged source policies; commitlint checks the declared Conventional Commits convention. Pre-commit also runs gitleaks and OSV-Scanner as adopted. A failing scan database update or missing binary is reported, not converted into success. Repeated network fetching can use a documented fresh local advisory cache, never an indefinitely stale success report.

**P1-CI-03.** Pre-push parses every ref update and rejects any target update of main, including deletion, forced updates and multi-ref pushes. It runs source checks, Knip and Vitest locally, preserving existing behavior and adding the required root quality/dependency checks as wired. Full Stryker and diff evidence run explicitly before PR review; do not force that expensive suite into every commit.

**P1-CI-04.** Required hosted checks retain the names Promotion branch and Source quality. Source quality performs frozen install, formatting, type-aware lint, independent typecheck, A/C/F structural checks, Knip, duplication, dependency direction/version checks, relevant security scans and Actions validation. Structural test-policy checks in this job are distinct from executing the test suite. Unsupported changed-workspace detection causes a full source scan.

**P1-CI-05.** actionlint validates workflow syntax and expression use; zizmor checks workflow security. Pin third-party Actions to reviewed immutable commit SHAs, use minimal permissions, avoid untrusted pull-request code with privileged credentials, and prevent untrusted caches/artifacts from crossing trust boundaries. Dependabot proposes reviewed updates; it cannot self-approve or bypass the gates.

**P1-CI-06.** GitHub initialization remains the approved one-time bootstrap: initialize main, base stage/work branches on that initial commit, then promote repository-owned stage to main through PRs. Block cross-repository lookalikes. After the remote exists, protect main with an empty bypass list, required PRs, both required checks and force-push/deletion blocking. Local hooks are early feedback; only actual server rules prove hosted enforcement.

**P1-CI-07.** Keep each future PR below 400 non-generated changed lines and fill the verification template. Split implementation into reviewable slices. Mark AI-written commits using the required trailer. Protected compiler, test, workflow, threshold, architectural-policy and infrastructure configurations require owner review. This specification does not authorize editing those files during this documentation task.

**P1-CI-08.** gitleaks scans relevant working/staged content and CI history ranges, including local tracker documents if committed. OSV-Scanner examines the actual lockfile. Do not allowlist a real credential, broadly suppress a vulnerability or lower severities to obtain a green result. Existing findings need explicit review/disposition. Reports must redact values and must not contain customer material.

### 12. Retained backend, data, AI and operations contracts

These requirements constrain future work; they do not expand Phase 1 into feature implementation.

**P1-FUTURE-01.** Phase 2 introduces oRPC/Zod contracts, typed browser-to-API status, Result unions, the HTTP/logger/config/ID/permission boundaries and required UI primitives. Outbound provider HTTP uses ky through the shared HTTP boundary, with the adopted eight-second timeout and GET-only retries. User-controlled URLs require the separate audited SSRF-safe fetch boundary; ordinary ky calls and an HTML parser do not establish SSRF safety.

**P1-FUTURE-02.** Phase 3 introduces Neon Postgres 18, Drizzle, drizzle-kit and pg. Database-generated UUIDv7 defaults remain authoritative; internal user identity remains independent of Clerk. Tenant data uses the tenant context, database constraints and ENABLE/FORCE RLS plus policy in the same additive migration. Use CONCURRENTLY for indexes with a compatible non-transactional migration path and Squawk validation; do not rewrite migration safety rules for convenience. Publish-after-write behavior uses an outbox.

**P1-FUTURE-03.** Use PGlite only for compatible real data-layer cases. Verify actual Postgres 18 behavior using official matching-major Docker containers, including role privileges, RLS, concurrency and extensions. A missing required feature in PGlite moves that case to real Postgres; do not mock it. Routine tests and periodic liveness must not spend hosted Neon compute. Staging verification and recovery remain in phases 5 and 15.

**P1-FUTURE-04.** Clerk remains behind the shared auth adapter, Dodo owns provider billing, and Postgres owns entitlements and the credit ledger. Upstash Redis plus the catalog-selected ratelimit SDK implements shared request throttling behind one rate-limit boundary. Rate limits, concurrent-job admission and durable paid usage are distinct controls. No Redis outage policy is inherited accidentally from SDK defaults.

**P1-FUTURE-05.** Mastra remains the workflow owner alongside Vercel AI SDK and the compatible Mastra/SDK/React bridges. Jobs execute in-process, with durable Postgres jobs/attempts and disposable Upstash progress. Reconcile ambiguous provider attempts before repeating billable operations. Version models, prompts and provider settings. Enforce independent rates, concurrency, tokens, tool counts, loop bounds, deadlines, cancellation and monetary limits before work, during work and at settlement.

**P1-FUTURE-06.** Treg and Monid remain eligible selected gateways for relevant search, extraction and media capabilities. Use only inspected endpoints with approved schemas, terms and spending controls. Keep credentials backend-only. Validate input and output; record external run IDs and actual usage; distinguish HTTP status from provider task outcome and billing. An estimate cap is not assumed to cap all final charges. No paid endpoint is invoked to write or verify this specification.

**P1-FUTURE-07.** Pino owns structured logging, Sentry application errors/performance and hosted PostHog product measurement. Langfuse remains optional, hosted, off by default and enabled through validated configuration; Mastra supplies runtime instrumentation and a compatible exporter when enabled. Do not introduce self-hosted telemetry into either 512 MB process. One instrumentation owner per operation prevents duplicate spans.

**P1-FUTURE-08.** Trace relevant frontend, request, job, attempt, provider and deployment identifiers across async work, retries, streams and cancellation. Correlation IDs are not authorization. Default telemetry contains safe metadata; prompt text, model output, documents and tool arguments/results require explicit capture policy and redaction for every destination. Billing remains durable in Postgres even when telemetry is disabled or unavailable. Telemetry export failure cannot repeat a business operation.

**P1-FUTURE-09.** Retain Mastra datasets/experiments/scorers and Promptfoo defensive evaluations when the real AI flow exists. Run deterministic policy/tool authorization tests alongside bounded quality evaluations. No prompt-injection resistance is claimed without an actual dataset, versioned execution and reviewed results.

**P1-FUTURE-10.** Browser PptxGenJS/JSZip owns editable PPTX. Gogonbutter is the primary whole-deck PDF converter; Typst is secondary only during its API unavailability. Per-slide PNG comes from slide HTML and offline HTML is a launch export. Do not replace these with react-pdf, a new Gotenberg container or production Chromium in the API. Existing Xberg PDF ingestion and DocConv screenshot OCR remain external integrations, not new application runtimes.

**P1-FUTURE-11.** Retain R2 persistence and lifecycle controls, DOMPurify where untrusted HTML is rendered, secure Node crypto and explicit link/upload threat controls. ClamAV and Safe Browsing/blocklists remain conditional on the actual threat model and available external resource boundary. They cannot be added as an unbudgeted third process. No claim that these scans ran is implied.

### 13. Completion and evidence contracts

| Gate | Required evidence before Phase 1 implementation is called complete |
|---|---|
| G01 Reproducible setup | Clean Windows and Linux frozen installs; exact versions; unchanged lockfile |
| G02 Build | Three production outputs build and start with correct workspace dependency resolution |
| G03 Real stack | Chromium direct navigation and reload for home/help/workspace plus exact API health result |
| G04 Lifecycle | Busy-port rejection, startup failure cleanup and normal shutdown without orphaned children |
| G05 Static quality | All required root checks pass with zero new warnings and declared nonempty source scopes |
| G06 Guardrail effectiveness | At-limit and over-limit negative controls prove key policies reject defects |
| G07 Behavioral protection | Requirement-derived red/green evidence and purposeful source-matching tests |
| G08 Coverage/mutation | Full local reports, correct comparison base, changed-file score ≥90%, changed-branch score ≥90% when applicable |
| G09 UI | Route/viewport screenshots, axe, Lighthouse samples, budget results and keyboard/focus review |
| G10 Security/workflow | Secret/advisory scan reports, hook behavior, actionlint/zizmor results and owner-reviewed configurations |
| G11 Contributor usability | Another contributor can follow setup, build, debug, test and failure-recovery instructions |
| G12 Promotion | Closing PR evidence, required hosted checks and verified branch protection once a remote exists |

Each record identifies revision, tool versions, operating system, command, scope, result, report location and remaining limitations. A skipped or blocked gate remains visibly incomplete. Existing passing quality-tool tests do not prove G01–G12. Phase 1 cannot close while required hosted verification remains impossible due to a missing remote; the work may be locally verified with that limitation clearly recorded.

## Testing Decisions

### Primary seam and prior art

Use the already approved public application boundary as the primary acceptance seam: clean local build → actual three-process startup → real browser navigation/reload → actual Fastify health response → complete teardown. This seam was approved in the Phase 1 handoff and record; no new interview is needed for this specification. It does not substitute for later typed API, authorization or persistence acceptance.

Existing guardrail tests already exercise complexity policies, test structure, push-ref policy and local diff evidence. Reuse their public CLI/process behavior and temporary Git-repository approach. The handoff records 20 earlier local tests and a focused push-guard mutation result; those historical observations are not rerun results for the future application baseline.

Prefer observable output, exit status, filesystem artifacts and real process behavior over internal call counts or private helper structure. Never write a test whose only assertion restates a configuration value. Policy configuration itself may be checked structurally, but effectiveness needs a deliberately violating input and a matching passing control.

### Requirement-to-test matrix

| Test ID | Requirement and scenario | Specific observable assertion |
|---|---|---|
| T01 | Frozen install on Windows/Linux | exit 0; exact selected versions; lockfile byte-identical |
| T02 | Manifest/lock mismatch in disposable copy | frozen install fails; no silent graph rewrite |
| T03 | Full production build and startup | each app ready on its declared port from built output |
| T04 | Home/help/workspace direct load and reload | expected URL, title, heading and working navigation after each load |
| T05 | Health request | status 200, JSON content type and exact status object |
| T06 | Liveness without external services | healthy response with provider credentials and DB absent; no provider dependency required |
| T07 | Each required port occupied in turn | startup fails naming the port; unrelated listener stays alive |
| T08 | Child application fails during startup | overall command fails; all owned sibling processes stop |
| T09 | Parent interrupted or smoke assertion fails | owned processes stop and ports can be rebound |
| T10 | Unknown route and missing asset | meaningful not-found state; no misleading success-shaped asset response |
| T11 | Legal package-root import | source check and production resolution succeed |
| T12 | Each forbidden dependency direction/deep import/cycle | nonzero check with specific rule and location |
| T13 | Browser transitively imports server secret module | boundary check rejects the path before bundle release |
| T14 | Strict type violations | compiler rejects unsafe index, optional misuse, implicit any and incompatible runtime global |
| T15 | A1–A6 at boundary and one above | passing boundary control; over-limit diagnostic; A6 warning exits nonzero |
| T16 | Dead export/file/dependency and unreachable code | the appropriate analyzer rejects each isolated violation |
| T17 | Debug statement or disabled code comment | exact policy diagnostic; legitimate documentation and browser printing accepted |
| T18 | Duplicate block using scanner defaults | duplicate rejected; refactored shared behavior accepted |
| T19 | Dependency version mismatch | syncpack fails; consistent exact/workspace versions pass |
| T20 | Environment/provider/HTTP escape pattern | structural check rejects each supported forbidden syntax; owning boundary accepted |
| T21 | Focused/skipped/zero-assertion/tautological test | test-policy command fails before acceptance |
| T22 | Repository-internal mock or test-environment branch | policy reports the forbidden behavior |
| T23 | Changed branch score just below and at 90% | below fails; at passes; no-branch diff explicitly not applicable |
| T24 | Changed-file mutation score just below and at 90% | below fails; at passes; no-coverage survivors not dropped |
| T25 | Dirty tree, missing base/report and renamed source | evidence preflight rejects invalid inputs; valid rename maps to the right source |
| T26 | Behavioral test run on old and changed code | requirement-specific assertion fails before and passes after implementation |
| T27 | Keyboard navigation and responsive overflow | all actual actions reachable; visible focus; viewport content fits |
| T28 | Introduced accessibility violation | axe gate fails with node/rule details; repaired page passes |
| T29 | Unapproved visual change | screenshot gate fails; approved deterministic baseline passes |
| T30 | Performance/transfer budget regression | Lighthouse/bundle gate fails on a controlled violation and records samples |
| T31 | Main-target ref changes, including multi-ref push | entire push denied; stage-target push accepted when checks pass |
| T32 | Promotion from fork or non-stage branch | Promotion branch check rejects it; repository-owned stage accepted |
| T33 | Synthetic scanner-safe secret fixture | scanner test proves rejection without real credentials in logs or commits |
| T34 | Invalid/insecure workflow fixture | actionlint/zizmor report relevant failures; valid fixture passes |
| T35 | Root policy/shared package changed | affected graph includes all relevant consumers; missing base cannot produce empty success |

Tests that create invalid source, workflows or manifests use isolated temporary fixtures and clean them up. They must not leave policy-violating files in production scope. Timing assertions use bounded process deadlines, not fragile millisecond performance expectations. Load testing, provider sandbox tests and database side effects activate with the corresponding feature.

### Future testing activation gates

- Phase 2: real typed API path, schema/error validation, public config projection, logging redaction, shared component interaction and Storybook accessibility.
- Phase 3: PGlite compatibility plus matching Postgres role/RLS/constraint/transaction/concurrency tests; Squawk migration safety.
- Phase 4: usable internal OpenAPI enables Schemathesis generated HTTP cases and oasdiff against a real accepted baseline. The first schema establishes a reviewed baseline; it does not report a fictitious compatibility comparison.
- Phase 5: Workers runtime/binding tests use the compatible Cloudflare Vitest plugin and isolated bindings; hosted smoke, controlled ZAP checks and initial k6 rehearsal target disposable or isolated staging resources.
- Phases 6–7: actual identity and billing boundaries, provider-approved fixtures/sandboxes and exact entitlement/ledger side effects.
- Phases 10–13: SSRF/upload cases, Mastra/Promptfoo evaluations, streaming/recovery/cancel cases, editor visual checks and actual export fidelity. pdf.js and pixelmatch export checks retain the approved CI-only placement.
- Phase 15: measured capacity, recovery, full browser/device rehearsal and release acceptance. Shell-only emulation does not satisfy these launch gates.

Schemathesis and ZAP are development/test tools; the no-Python application-runtime rule does not prohibit an isolated tool runtime or container. Do not add Python as a Slides service or first-party implementation language to run them. Scanner container images and tool versions still require reproducible reviewed acquisition.

## Out of Scope

This request performs no implementation: no dependency installation, app creation, protected config edit, schema migration, provider invocation, commit, remote setup, deployment or pull request publication.

Phase 1 implementation excludes persistent customer data, hosted resources, runtime admin UI, typed application business API, Clerk login screens, subscriptions, credit ledger, AI calls, source processing, editor, exports, published snapshots, comments and production instrumentation. They remain required in their owning phases. This specification does not remove them from Slides V1.

Also outside Slides V1 are native desktop/mobile applications, Rust application code, direct audio/video transcription, recording, transitions/narrated video, Google Slides export, team editing and public REST/MCP exposure. FFmpeg is explicitly excluded as requested. Unrelated calendar, meeting, social and SMS integrations do not acquire scope merely because they appear in the catalog.

## Further Notes

### A. Complete catalog disposition

The ledger accounts for the named tools, platforms, integrations and meaningful mechanisms in all 18 sections of `finalstack.md`. Repeated appearances are consolidated into one row. Section numbers refer to that supplied catalog.

Disposition meanings:

- **P1:** required for the Phase 1 baseline when implementation is authorized.
- **Retained:** required/selected for the applicable Slides capability in its owning later phase; no installation merely to complete this document.
- **Conditional:** no current mandatory consumer; evaluate at the stated trigger and record adoption or exclusion before shipping that capability.
- **Excluded/replaced:** deliberately not part of the Slides V1 selection, with the reason shown.

| Catalog area | Tool or mechanism | Disposition and explicit reason/trigger |
|---|---|---|
| §2 | TypeScript | P1; sole first-party language/typechecker, approved version target |
| §2 | Node.js | P1; API/tooling runtime, exact version verification required |
| §2 | pnpm | P1; one frozen workspace graph |
| §2 | Turborepo | P1; task ordering, scope and deterministic build caching |
| §2 | Astro | P1; public pages/help; future guest viewer remains Astro |
| §2 | Vite and React | P1; workspace shell and application build |
| §2 | Fastify | P1; actual API process and health endpoint |
| §2 | oRPC | Retained Phase 2; typed status/API contract, no second transport contract |
| §2 | Zod | P1 for introduced runtime boundaries; expanded shared contracts Phase 2 |
| §2/8 | PostgreSQL 18 on Neon | Retained Phase 3; no DB required for Phase 1 smoke |
| §2/8 | Drizzle ORM and drizzle-kit | Retained Phase 3; schema/query/migration ownership |
| §2/8 | node-postgres / pg | Retained Phase 3; API pool, no edge/client DB connections |
| §2/14 | Oxfmt | P1; sole formatter |
| §2/14 | Oxlint and compatible type-aware backend | P1; retain oxlint-tsgolint integration after compatibility verification |
| §2/9/17 | @upstash/ratelimit | Retained shared SDK selection; install with real rate-limit boundary in Phases 2/6 |
| §3 | Render | Retained Phase 5; main API deployment, no deployment this phase |
| §3 | Cloudflare Workers | Retained Phase 5 hosting; app builds remain compatible |
| §3/11 | Cloudflare R2 | Retained Phase 3 storage contract, hosted checks later |
| §3 | Upstash Redis | Retained; shared limits/progress/counters, never monetary source of truth |
| §3/9 | Clerk | Retained Phase 6; provider behind auth adapter |
| §3/10 | Dodo Payments and official SDK | Retained Phase 7; provider protocol and idempotent ledger integration |
| §3/10 | Brevo | Retained Phase 7; HTTP transactional email boundary |
| §3/10 | Amazon SES | Conditional post-launch stage; no second launch sender or automatic migration |
| §3/10 | Treg | Retained capability gateway option for required external search/data/media, Phase 10/11 endpoint selection |
| §3/10 | Monid | Retained capability gateway option on the same bounded selection terms; do not call both without a reason |
| §3/9 | Infisical | Retained secrets authority; Phase 1 documented workflow, deployment sync Phase 5; credential-free smoke |
| §3 | GitHub and GitHub Actions | P1 source/promotion gates once remote exists; absence remains a blocker to hosted verification |
| §3 | Dependabot | P1 reviewed dependency-update setup, never unreviewed auto-adoption |
| §3/17 | Render and Wrangler deployment configuration | Retained Phase 5; no infrastructure edit during specification |
| §4 | Validated project-wide config contracts | P1 architecture/structural guardrails; runtime store/admin implementation Phases 2/4 |
| §5 | Tailwind CSS v4 | P1 shell styling when used; shared tokens extend Phase 2 |
| §5 | shadcn/ui and Radix UI | Retained shared UI, Phase 2 or first actual shell control; no unused component dump |
| §5 | Phosphor / @phosphor-icons/react | Retained selected icon family; first icon consumer triggers package |
| §5 | React Router data-router mode | Excluded/replaced by accepted TanStack Router, D-027 and Q49 |
| §5 | TanStack Query | Retained Phase 2 typed server state; no fake API query to justify installation |
| §5 | oRPC React Query utilities | Retained Phase 2 compatible typed query integration |
| §5 | React Compiler | P1 compatible build integration target; compatibility must be demonstrated |
| §5 | @rolldown/plugin-babel | Conditional exact integration dependency for selected React Compiler/Vite combination; do not assume it is needed by every version |
| §5 | XState, xstate, @xstate/react | Retained for real branching workflows, Phases 10–12 |
| §5 | React Hook Form | Retained for sufficiently complex forms in Phases 6/10; simple links do not need form state |
| §5 | TanStack Table | Conditional first actual sortable/filterable/selectable data-table requirement; editable slide tables alone do not establish a data-grid need |
| §5 | Recharts | Retained Phase 12 editable chart/rendering workflow |
| §5 | dnd-kit | Conditional/deferred by D-027 until an interaction needs it beyond adopted react-moveable |
| §5 | Tiptap | Retained Phase 12 rich-text editing |
| §5 | react-day-picker | Excluded from current selection; no calendar-date UI requirement; reconsider only if a real date picker is specified |
| §5 | Astro content collections and MDX | P1 Starlight/help content as applicable; schemas and generated paths remain validated |
| §5 | @astrojs/sitemap | Retained Phase 8 indexable public-site release; do not expose private/guest URLs automatically |
| §5/11 | Satori and resvg | Conditional generated social-image feature; not needed for the slide HTML-to-PNG exporter |
| §5 | node-qrcode | Excluded from current selection; no approved QR product feature |
| §6 | Native React/Rust apps, bridges and packaging | Excluded from web-only V1; no native build pipeline |
| §7/12 | Pino | P1 API logging through logger boundary; later shared tracing metadata |
| §7 | ky | Retained Phase 2 shared outbound HTTP, bounded calls and adopted retry policy |
| §7 | fastify-raw-body | Retained Phase 4/7 provider webhook verification when original bytes are required |
| §7/12 | Inngest | Excluded/replaced by D-026/Q50 in-process runner, Postgres attempts and Upstash progress |
| §7 | cheerio | Conditional first permitted HTML extraction task; not a sanitizer or SSRF defense |
| §7 | nanoid | Conditional actual short non-secret public identifier requirement; not internal database UUIDs or security tokens |
| §7 | esbuild | P1 API production-bundle target; verify buildless package inclusion and Node runtime dependencies |
| §8 | Database UUIDv7 defaults | Retained Phase 3; application-generated entity UUID replacement is forbidden |
| §8 | Postgres full-text search | Retained first library-search need if sufficient; no extra search service by default |
| §8/12 | pgvector | Conditional only if measured vector retrieval/embeddings are actually specified; no automatic vector DB |
| §9 | Better Auth | Deferred future owner-approved migration; excluded as a second launch auth implementation |
| §9 | node:crypto | Retained built-in for required security operations; do not build custom cryptography |
| §9 | randomBytes/randomInt | Retained for security-sensitive randomness at actual use |
| §9 | timingSafeEqual | Retained where the verified protocol needs constant-time comparison with safe length/encoding checks |
| §9 | DOMPurify | Retained Phases 10–13 for untrusted HTML at appropriate runtime boundary |
| §9/11 | ClamAV | Conditional upload threat-model control, resource/service boundary reviewed before adoption; not removed silently |
| §9 | Google Safe Browsing API and open blocklists | Conditional link threat checking in Phase 10; distinct from mandatory SSRF prevention |
| §10 | React Email | Retained for required application email templates in Phase 7 |
| §10 | Google OAuth | Retained Phase 6 through Clerk's approved identity flow |
| §10 | Google Calendar API and googleapis | Excluded; no calendar-sync or scheduling feature |
| §10 | Google Meet APIs | Excluded; no meeting creation feature |
| §10 | Meta WhatsApp Cloud API | Excluded; no WhatsApp product capability |
| §10 | Meta Instagram API | Excluded; no Instagram product capability |
| §10 | MSG91 | Excluded; no SMS requirement |
| §10 | Twilio and clients | Excluded; no SMS/telephony requirement |
| §10 | Gateway MCP/CLI/OAuth integration modes | Conditional development or connected-user capability only; no public Slides MCP in V1 |
| §11 | sharp | Conditional Phase 10 asset transforms; inspect resource/format needs first |
| §11 | @react-pdf/renderer | Excluded from Slides exporter; approved PDF route is Gogonbutter/limited Typst fallback; reconsider only for a separate report need |
| §11 | FFmpeg | Explicitly excluded at user request; no direct A/V processing or narrated video in V1 |
| §12 | Mastra | Retained Phase 11 primary AI framework/workflow owner |
| §12 | Vercel AI SDK | Retained Phase 11 model/application streaming companion |
| §12 | @mastra/ai-sdk, ai, @ai-sdk/react | Retained compatible bridges where required; verify actual versions and stream protocol together |
| §12 | Project-owned AiService boundary | Retained Phase 11 stable product operations boundary; not an unused wrapper in Phase 1 |
| §12/14 | Mastra datasets, experiments and scorers | Retained Phase 11 bounded reproducible evaluations |
| §12 | Langfuse and Mastra exporter | Retained optional Cloud Hobby/HTTPS integration per D-031/Q52/Q54; explicit exception to catalog's mandatory primary-destination wording |
| §12 | Sentry | Retained hosted error/performance ownership, Phase 5 operational baseline onward |
| §12 | PostHog | Retained hosted product analytics; measure agreed events in Phase 14; cohort rollout remains deferred |
| §12 | Connected execution IDs and usage limits | Retained throughout request/job/provider integration; not authorization or billing storage |
| §13 | Intl.NumberFormat/DateTimeFormat/DisplayNames | Retained built-ins for relevant locale-aware presentation |
| §13 | Intl segmentation/plurals/lists | Retained as content and message behavior requires |
| §13 | date-fns | Conditional date arithmetic/relative dates beyond adequate Intl/built-ins |
| §9/13 | WHATWG URL | P1 for introduced URL parsing; retained audited URL-fetch boundary later |
| §14 | TypeScript independent check | P1; separate from lint and build |
| §14 | dependency-cruiser | P1 graph direction/runtime/private-entry/cycle policy |
| §14 | Knip | P1 unused source/exports/dependencies |
| §14 | ast-grep | P1 precise structural/config/env/security policy |
| §14 | jscpd | P1 zero detected duplicate blocks using default block size |
| §14 | syncpack | P1 dependency-version/protocol consistency |
| §14 | Husky | P1 hooks; retain existing pre-push contract |
| §14 | lint-staged | P1 staged source checks |
| §14 | commitlint | P1 commit convention |
| §14 | gitleaks | P1 staged/source/history secret scans |
| §14 | OSV-Scanner | P1 actual lockfile vulnerability scan |
| §14 | Vitest | P1 purposeful unit/integration/tooling tests |
| §14 | Testing Library | P1 real shell interaction tests when React behavior exists |
| §14 | fast-check | P1 policy invariants where useful; later concurrency/billing properties |
| §14/15 | Playwright | P1 real-stack Chromium plus visual/responsive/interaction checks; launch browser matrix later |
| §14 | Schemathesis | Retained Phase 4 once usable OpenAPI exists; disposable target and identities, not a pretend Phase 1 check |
| §14 | Stryker | P1 full local first-party plan and reviewed diff evidence |
| §14 | Docker and official PostgreSQL | Retained Phase 3 matching real DB; no Docker prerequisite for credential/DB-free Phase 1 smoke |
| §14 | Provider sandboxes/test modes | Retained with actual integrations; if unavailable record documented-contract evidence and missing live verification |
| §14 | @cloudflare/vitest-plugin | Retained Phase 5 first Workers/binding behavior; compatible version pair, no Node-only substitute for edge proof |
| §14 | oasdiff | Retained Phase 4 first internal OpenAPI baseline and subsequent compatibility changes |
| §14 | Grafana k6 | Retained Phase 5 initial isolated load rehearsal, Phase 15 measured capacity gates |
| §14 | actionlint | P1 Actions syntax/expression validation |
| §14 | zizmor | P1 Actions security policies |
| §14 | MSW | Conditional approved third-party network fakes; never an internal Slides API replacement |
| §14 | ZAP | Retained isolated runtime/API security checks from Phase 5; safe targets and no real customer data |
| §15 | Lighthouse | P1 built-route lab audits |
| §15 | Lighthouse CI / @lhci/cli | P1 repeatable route-specific budgets, samples and reports |
| §15 | Playwright screenshots and browser emulation | P1 actual route/viewport baselines; expanded browser/device support later |
| §15 | axe-core / @axe-core/playwright | P1 automated route-state accessibility with manual focus checks |
| §15 | Storybook / @storybook/react-vite | Retained Phase 2 shared-component workflow |
| §15 | Storybook play / @storybook/addon-vitest | Retained same component activation, meaningful interaction assertions |
| §15 | @storybook/addon-a11y | Retained same component activation, reviewed accessibility failures |
| §15 | Chrome DevTools Performance | P1 diagnostic tool when runtime rendering needs investigation |
| §15 | rollup-plugin-visualizer | P1 compatible built-bundle report and import-cost diagnosis |
| §15 | web-vitals | Conditional post-launch field-measurement gap after existing observability is evaluated |
| §16 | Explicit caches, keys, TTLs and invalidation | Retained Phase 5/13 public/private publication behavior; build cache correctness starts P1 |
| §16 | Draft/publish, recovery and buffered counters | Retained owning persistence/sharing phases; no fake baseline implementation |
| §17 | Public package entries/private internals | P1 enforce structure and dependencies at first actual package |
| §17 | Example package template | Conditional contributor need; do not create an unused production example package |
| §18 | Maintenance/security/license/terms review | P1 and every later adoption; no GitHub-star threshold |

### B. Slides additions and historical removals

The following tools are required or explicitly recorded by the Slides decisions even though they are not all named in the generic catalog. They must not disappear when applying the catalog.

| Tool/choice | Disposition |
|---|---|
| Starlight | P1 help/docs frontend with Astro |
| TanStack Router | P1 selected application router, replaces catalog React Router |
| Zustand and Immer | Retained Phase 12 editor-local state, distinct from Query server state |
| react-moveable | Retained Phase 12 direct manipulation |
| A2UI | Retained Phase 11 clarification and template/brand conflict interactions |
| @t3-oss/env-core | Retained shared Zod environment access in Phase 2 |
| Biome narrow rules and oxc-parser | P1 existing supplemental complexity/test-structure checks; no replacement formatter |
| PGlite | Retained compatible data-layer tests, Phase 3 |
| Squawk | Retained Phase 3 migration safety |
| Promptfoo | Retained Phase 11 defensive evaluation; no unmeasured safety claims |
| PptxGenJS and JSZip | Retained Phase 13 browser editable-PPTX export |
| pdf.js and pixelmatch | Retained Phases 12–13 export/fidelity evidence, CI-only per D-032 |
| Gogonbutter and constrained Typst fallback | Retained external PDF conversion, no new converter service |
| Existing Xberg PDF integration / DocConv OCR | Retained Phase 10 external ingestion; no new Xberg app dependency here |
| Pexels then approved Unsplash | Retained Phase 10/11 stock images, attribution and provider terms |
| Generated-image provider, including earlier fal.ai proposal | Provider remains open; do not silently select one from historical evidence |
| Prettier | Removed by accepted Oxfmt decision |
| Python, FastAPI, uv, Ruff, mypy and pytest app stack | Removed from first-party application architecture by D-018; isolated third-party scanner tooling is a separate concern |
| Docling, pandas, trafilatura, yt-dlp, PaddleOCR, OpenCV, scikit-image and python-pptx application services | Removed with the proposed Python service; source extraction uses approved external boundaries |
| Gotenberg container | Removed; not the owner's Gogonbutter service |
| BullMQ, separate Redis worker and Hocuspocus/Yjs collaboration service | Removed from V1 architecture; no separate worker or real-time multi-user editing |
| Next.js and React Router data mode | Not selected; Astro/Vite and TanStack Router remain authoritative |
| Plausible/Umami and self-hosted analytics | Replaced by hosted PostHog selection |
| Local/self-hosted Langfuse | Not selected for launch; hosted optional tracing only |
| Public MCP TypeScript SDK integration and Google Slides export | Deferred outside V1; not needed for baseline or approved launch exporters |

Excluded means excluded from the specified Slides selection, not deleted from the user's attached source documents or uninstalled from the machine. Conditional tools are not secretly rejected. Their activation requires the capability, budget, compatibility, licensing and package approval evidence described above.

### C. Current state and unimplemented work

Inspection on 2026-12-17 found an unborn `stage` branch with no remotes and untracked existing repository files. Root quality tooling, lockfile, Knip, Vitest/Stryker tools, pre-push hook and source workflow already exist. The application/package workspace, Turbo graph, remaining strict config and commands, full smoke test and contributor setup remain pending. The existing root manifest has no `check`, `dup` or `deps:check` script. This is a finding, not permission to implement them during this task.

The existing verification record reports earlier frozen-install/static/test success and focused push-guard mutation evidence; it explicitly leaves full mutation, actual-base coverage, Linux and real-stack completion outstanding. This specification does not upgrade that evidence or claim new application behavior.

### D. Sources and provenance

All five supplied attachments were read and matched byte-for-byte to their repository counterparts by SHA-256. The hashes below identify the inputs before this specification was written.

| Input | SHA-256 |
|---|---|
| [finalstack.md](../../docs/archive/original-references/finalstack.md) | F9C974C36483F23BD95B98A2C5232252FA6BE717281EEE69CCF171A42D21059F |
| [Decision log](../../docs/archive/research/early-grilling.md) | 17DF4D3B199A21F7F4170E9D703525ADD96CAFD8033A43B9B374C5814C631935 |
| [Specification plan](../../docs/roadmap.md) | A2AEB33D233E697FB7CD3122E5B55721C2CB508EBDD76C8280F6237E0B44056D |
| [Adopted stack](../../docs/tech-stack.md) | 30E1AE234BDC45750D8E91F7BC6F450AB0148790E70636573BC8612FB5CFF488 |
| [Issue tracker](../../AGENTS.md#issue-tracker) | E6B06855F9D8944B600E5A42A68C89EDFC081C171B562C96812667D67AFE6787 |

Also consulted the supplied timestamped handoff, [repository instructions](../../AGENTS.md#rules-for-ai-agents-and-contributors), [glossary](../../GLOSSARY.md), [triage labels](../../AGENTS.md#triage-labels), [domain instructions](../../AGENTS.md#domain-docs), [Phase 1 record](#phase-1-monorepo-and-quality-baseline), [scaffold specification](../phase-5-environments-ci-and-staging/spec.md#application-scaffold-and-shared-foundations), [testing/evidence](../../docs/testing.md), [configuration reference](../phase-4-api-foundation-and-runtime-configuration/spec.md#configuration-reference), [architecture](../../docs/architecture.md), [toolchain decision](decisions.md#d-015--toolchain-and-hosting), [quality decision](decisions.md#d-032--quality-gates-guardrails-and-strictness), and accepted configuration and stack ADRs.

Technical references checked while specifying tool semantics: [TypeScript option reference](https://www.typescriptlang.org/tsconfig/) for strict/source behavior, [Stryker metrics](https://stryker-mutator.io/docs/mutation-testing-elements/mutant-states-and-metrics/) for mutant states, [Stryker JavaScript configuration](https://stryker-mutator.io/docs/stryker-js/configuration/) for mutation-plan configuration, and [Cloudflare Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/) for edge-runtime tests. These support the tool contracts, not a claim that the chosen package matrix has been installed or verified.

### E. Remaining implementation prerequisites

1. Verify availability and compatibility of the approved version targets on Windows/Linux and resolve the observed Node mismatch before recording implementation evidence.
2. Obtain package-specific approval for newly needed dependencies and owner review of initial protected configurations, including newly proposed UI budgets.
3. Establish the approved initial Git history and remote before generating actual-base PR evidence or verifying GitHub enforcement.
4. Implement and verify G01–G12 in subsequent authorized work; do not mark this planning artifact as a completed Phase 1 build.
5. Resolve feature-specific open providers, budgets and settlement rules only in their owning phases. They do not require an interview to publish this Phase 1 specification.

## Comments

2026-12-17: Published locally using the requested to-spec workflow. Scope is specification only. No implementation tickets, hosted issues or application changes are created by this publication.

## Spec 16. Developer setup and engineering workflow

**Depends on.** Spec 1.

**Covers.** Define the contributor workflow for frozen installs, environment setup, local Postgres, migration and resets, workspace commands, debugging, hooks, code review and release handoff. [Repository commands](../../AGENTS.md#commands) · [Monorepo decision](decisions.md#d-019--monorepo-and-package-manager)

**Related sources.** [Approved tooling and workflow](decisions.md#30-phase-1-monorepo-and-quality-baseline) · [D-015](decisions.md#d-015--toolchain-and-hosting) · [D-018](decisions.md#d-018--runtime-languages) · [D-032](decisions.md#d-032--quality-gates-guardrails-and-strictness)

**Done when.** A developer follows the setup guide from a clean checkout, runs each app and its checks, then resets local data without using a hosted database.

**Open or to verify.** Verify the published contributor workflow against the hosted repository when it is configured. Windows and Linux have passed the local setup and browser smoke. [Phase 1 tooling and status](#implementation-status)

## Phase 1. Monorepo and quality baseline

This specification covers the first runnable local workspace and its quality gates. It records the Phase 1 slice of the [build plan](../../docs/roadmap.md#phase-1-monorepo-and-quality-baseline).

The [detailed Phase 1 tracker specification](#phase-1--monorepo-and-quality-baseline) expands this approved record with requirement IDs, strict configuration targets, command contracts, UI gates, acceptance cases and a complete stack disposition. It is specification only and does not change the implementation status below.

### Implementation status

`stage` contains the pnpm workspace, the build graph, the three applications and the root development and production launchers. Implementation and local verification are complete: the built-stack smoke, shared UI tests, quality checks, coverage and mutation evidence, and UI, axe and Lighthouse audits passed. Hosted GitHub promotion checks await a configured remote. [Local verification evidence](../../docs/testing.md#phase-1-tooling)

From the repository root, use Node.js 26.15.1 and pnpm 12.29.0 to run the available checks. The [root toolchain record](#phase-1-root-toolchain) lists the workspace pins and package review.

```powershell
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm build:local
pnpm test:e2e
```

Use `pnpm check`, `pnpm knip` and `pnpm dup` to check source. Use `pnpm test:coverage` and `pnpm test:mutation` for separate local reports. `pnpm verify:local <base>` validates the clean commit and Git base before collecting reports, then scores changed-file mutation coverage and changed branch coverage against that base.

### Approved baseline

- Use one pnpm workspace, one lockfile, and a Turborepo task graph. The entry points are `apps/site` (Astro and Starlight), `apps/web` (Vite and React), and `apps/api` (Fastify). Shared packages expose their TypeScript source through public root exports. [Workspace decision](decisions.md#d-019--monorepo-and-package-manager)
- Use exact pins of Node.js 26.15.1 LTS, pnpm 12.29.0, and TypeScript 7.1.2 for development and CI. Verify the combination with a clean build and frozen install. [Node.js release](https://nodejs.org/en/blog/release/v26.15.1) · [pnpm release](https://registry.npmjs.org/pnpm/12.29.0) · [TypeScript release](https://registry.npmjs.org/typescript/7.1.2)
- Verify clean setup in native Windows PowerShell and on Linux. Use Linux for GitHub Actions. Verify local Windows setup and hooks before marking Phase 1 complete.
- Use TypeScript 7 as the sole typechecker. Keep Astro templates thin and put logic in `.ts` or `.tsx` files checked by TypeScript. Verify the templates through the build and real-browser smoke test. Revisit template typechecking when stable Astro support for TypeScript 7 is available. [Astro compatibility tracking](https://github.com/withastro/roadmap/discussions/1321)
- Run Vitest, Playwright smoke, full repo-wide Stryker, and diff coverage on the developer's machine. GitHub Actions verifies the promotion branch and runs fast source checks on pull requests. [Quality decision](decisions.md#d-032--quality-gates-guardrails-and-strictness)
- The project owner reviews the initial protected TypeScript, testing, CI, and other quality configuration files. [Repository rules](../../AGENTS.md#files-you-must-not-edit-without-a-human-reviewer)
- Keep each pull request under 400 changed lines of non-generated code. Prove the full Phase 1 gate on the pull request that completes the baseline.
- Astro owns guest routing. The Phase 1 smoke test exercises the site, workspace, and API without a share link.

### Local startup and smoke test

Run `pnpm dev` from the repository root to start all three apps on the fixed localhost ports below. If a port is busy, report which port is in use and fail startup.

| App | Local port | Phase 1 entry points |
|---|---:|---|
| `apps/site` | 4321 | `/` and `/help` |
| `apps/web` | 5173 | `/app` |
| `apps/api` | 3000 | `GET /healthz` returns HTTP 200 with `{"status":"ok"}` |

Run `pnpm build:local` then `pnpm start` to preview the built stack. The root launcher prefixes each child process's logs with the application name. Use Ctrl+C to stop the stack. If startup reports a busy port, stop its owning process or close the other stack session before retrying.

Open [the public site](http://127.0.0.1:4321/), [help](http://127.0.0.1:4321/help) or [the workspace](http://127.0.0.1:5173/app). To explore the shared Authorship UI catalog, run `pnpm --filter @acme/ui storybook` and open [Storybook](http://127.0.0.1:6006/). The workspace uses the shared theme and shows the configured product name and artifact types. Phase 6 adds customer sign-in, sessions and recovery. Phase 8 adds the product website and onboarding, and Phase 12 adds the full editor. [Build plan](../../docs/roadmap.md)

Run `pnpm test:e2e` to build and start all three apps without credentials or a database. Chromium opens and reloads `/`, `/help`, and `/app`. The suite checks the API's exact status response, workspace navigation and error recovery, and missing assets. Playwright stops the stack when the suite ends.

### Branch and merge policy

Initialize `main` once on GitHub. Base `stage` and the work branches on that initial commit.

Promote work through `stage` and open a pull request from the repository's `stage` to `main`. The local pre-push hook rejects every ref update targeting `main`. The GitHub pull request workflow rejects promotion from any other branch or repository.

Once GitHub has the initial `main` branch, enforce pull requests through a ruleset targeting `main`. Leave the bypass list empty and require the **Promotion branch** and **Source quality** checks. Block force pushes and deletion on `main`. The local hook supplies early feedback, and the ruleset enforces the policy for all clients.

Install gitleaks 8.30.1, OSV-Scanner 2.7.0, actionlint 1.7.12 and zizmor 1.33.1 on your PATH. The pre-commit hook runs read-only checks on staged source and workflow files, redacts findings from the staged secret scan, and queries current OSV advisories for the staged lockfile. Commitlint enforces Conventional Commits. Run `pnpm security:check` to scan the working tree and its lockfile, `pnpm workflows:check` to validate Actions and Dependabot definitions, and `pnpm test:security` to exercise the secret and workflow rejection fixtures. Dependabot targets `stage` for npm and Actions version updates, which follow the usual pull request review.

Source CI scans the pull request commit range for secrets and runs the declared static gates, including `pnpm typecheck` and `pnpm deps:check`. Pre-push runs `pnpm check`, Knip, duplication and dependency checks locally. Type-aware lint runs against full projects during pre-push and source CI. Run `pnpm verify:local origin/stage` before opening a PR into `stage`, or `pnpm verify:local origin/main` when promoting `stage` to `main`. The command generates coverage and mutation reports and scores the diff. A Git base and a tested commit are required to score a PR.

Attach the tested commit, red and green test results, diff branch coverage, and changed-file mutation results to the pull request. The project owner verifies this evidence before promotion. Document any surviving mutants. Record a warning if test-first chronology cannot be established. Show that a test move or a stronger replacement preserves its assertions.

### Complexity and size

Run `pnpm quality` from the repo root. The pre-push hook and the GitHub Actions check use the same command and limits. Diagnostics report the rule and source location. Make the Actions check required when the GitHub repository is available.

| ID | Rule | Maximum | Severity |
|---|---|---:|---|
| A1 | Cyclomatic complexity per function | 10 | Error |
| A2 | Cognitive complexity per function | 15 | Error |
| A3 | Function length in lines | 40 | Error |
| A4 | File length in lines | 300 | Error |
| A5 | Nesting depth | 3 | Error |
| A6 | Parameters per function | 4 | Warning |

Check first-party app code, shared packages, tests, and tooling. Count physical lines, including blanks and comments, and measure complete Astro files for A4. A5 measures code block nesting. Exclude dependency and generated output directories, lockfiles, and prose docs.

Use Oxlint for A1, A3, A5, and A6, Biome's cognitive-complexity rule for A2, and a physical line count for A4. A1–A5 report errors. A6 reports a warning and fails the command, so a function with five or more parameters must be fixed before push and PR approval. Verify each threshold with an at-limit and an over-limit case.

### Duplication

Run `pnpm dup` with jscpd's default block size. Scan first-party source and exclude generated output. Fail on any detected duplicate block.

### Dead code and leftovers

| ID | Requirement | Severity |
|---|---|---|
| C1 | Reject unused exports, files, functions, parameters, and dependencies through Knip and TypeScript's `noUnusedLocals` and `noUnusedParameters`. | Error |
| C2 | Parse comments to detect disabled code. | Error |
| C3 | When a change adds a replacement function and leaves the old function with zero references, delete the old function. | Error |
| C4 | Reject unreachable branches and code after `return` or `throw`. | Error |
| C5 | Reject leftover debug output, including `console.log`, `print`, and `debugger`. | Error |
| C6 | Remove code that serves no current purpose, including disabled code left in a comment. | Error |

Oxlint enforces C4 and C5 in `pnpm quality`. C5 allows explicit `window.print()` for user-facing print actions.

### Tests

| ID | Requirement | Severity |
|---|---|---|
| F1 | Give every first-party executable source file a matching test file. A `foo.ts` source file has a `foo.test.ts` test file. Generated files and type-only declarations are excluded. | Error |
| F2 | Require assertions about actual behavior. Reject tests with zero assertions and tautologies such as `expect(true)`. | Error |
| F3 | Reject tests that only verify snapshots or that mock the behavior under test. | Error |
| F4 | Use the full local Stryker report to require at least 90% mutation coverage on changed source files. Review surviving mutants. | Error |
| F5 | Require at least 90% coverage of branches whose condition or body intersects changed lines. A diff without changed branches has no branch-coverage minimum. | Error |
| F6 | Show that a new behavior test fails on the old code and passes on the new code. | Error |
| F7 | Derive tests from the spec and write them before the implementation. | Warning |
| F8 | Reject focused or skipped tests, test or assertion deletions, and changes that weaken a test to hide a bug. | Error |

Biome detects focused and skipped tests in `pnpm quality`. The parser checks comments and test structure in JavaScript and TypeScript. It checks for matching test files for Astro sources as well. Knip checks unused files, exports and dependencies. The TypeScript unused-local and unused-parameter checks depend on the pending TypeScript configuration. Review red and green evidence and assertion preservation in the pull request.

## Phase 1 root toolchain

The root manifest pins Node.js 26.15.1 LTS, pnpm 12.29.0, TypeScript 7.1.2, and Turborepo 2.11.16. `pnpm-workspace.yaml` discovers `apps/*` and `packages/*`, enforces engine compatibility, and fails when a script would need stale dependencies reinstalled. `pnpm install --frozen-lockfile` uses the root lockfile.

Phase 2 moved the compiler pin to TypeScript 7.1.2 so Storybook can read component types for Controls and Docs. [TypeScript registry metadata](https://registry.npmjs.org/typescript/7.1.2) · [Storybook TypeScript integration](https://storybook.js.org/docs/configure/integration/typescript)

`pnpm build` runs Turbo's workspace build graph. Buildless workspace packages participate through manifest dependencies, so edits to their source affect consuming builds. Turbo caches `dist/` outputs locally. The root TypeScript configurations, `packages/local-stack/index.ts`, `pnpm-workspace.yaml`, and the declared build environment variables participate in build hashing. Development and production server tasks are persistent and uncached.

### Package review

| Tool | Selected version and role | Upstream metadata checked on 2026-12-17 |
|---|---|---|
| Node.js | 26.15.1 LTS, project runtime | Node.js release team, MIT with bundled third-party licenses. Official Windows and Linux x64 artifacts and SHA-256 sums. Minimal Ubuntu requires `libatomic1` for the official Linux executable. [Release](https://nodejs.org/en/blog/release/v26.15.1) · [Checksums](https://nodejs.org/dist/v26.15.1/SHASUMS256.txt) |
| pnpm | 12.29.0, dependency installer and workspace runner | Latest 12.29.0, pnpm maintainers including `zkochan` and `pnpmuser`, MIT, Node `>=18`. Registry package declares `install.js` for preinstall and postinstall to set up pnpm itself. The project lock pins the platform executables for Windows and Linux. [Registry metadata](https://registry.npmjs.org/pnpm/12.29.0) |
| TypeScript | 7.1.2 (originally 7.0.2 on 2026-12-17), independent compiler and typechecker | Microsoft TypeScript maintainers, Apache-2.0, Node `>=16.20.0`. Windows and Linux native compiler packages, no peers or install lifecycle scripts. Bumped from 7.0.2 to 7.1.2 in Phase 2 for Storybook compiler API support. [Registry metadata](https://registry.npmjs.org/typescript/7.1.2) |
| Turborepo | 2.11.16, task ordering and build cache | Vercel release maintainers, MIT, Windows and Linux x64 and arm64 binaries, no Node engine declaration, peers or install lifecycle scripts. Latest 2.11.17 was published on 2026-12-17 and fell within pnpm's 24-hour release-age window. 2.11.16 was published on 2026-12-16 and passed that policy. [Registry metadata](https://registry.npmjs.org/turbo) |

The npm registry advisory check reported no advisory for the selected direct Turbo and TypeScript versions. The frozen install ran the repository's existing Husky `prepare` script and required no new dependency lifecycle approvals.

The workspace build uses the native React Compiler path in `@vitejs/plugin-react` 6.3.1. Its published peer range accepts `oxc-transform-react` 0.156.0 (Oxc, MIT, published 2026-10-27). The package and its Windows x64 and Linux x64 GNU bindings declare no install lifecycle scripts. Vite loads the binding through its React plugin. [Vite React plugin documentation](https://github.com/vitejs/vite-plugin-react/tree/main/packages/plugin-react#react-compiler) · [Oxc registry metadata](https://registry.npmjs.org/oxc-transform-react/0.156.0)

`pnpm bundle:analyze` uses `rollup-plugin-visualizer` 7.3.0 (btd, MIT, published 2026-11-24, no install lifecycle scripts) to build the workspace and write `reports/bundle/workspace.html`. The report stays outside the deployed `dist` tree. The Windows build emitted React Compiler memoization in the lazy workspace chunk, which measured 0.47 kB gzip. The main JavaScript chunk measured 96.61 kB gzip in the same build. [Visualizer registry metadata](https://registry.npmjs.org/rollup-plugin-visualizer/7.3.0)

React Testing Library 16.3.3 (Testing Library maintainers, MIT, published 2026-08-27) supports React 19 and requires DOM Testing Library, pinned to 10.4.2 (same maintainers, MIT, published 2026-09-13). Vitest uses jsdom 31.3.0 (jsdom maintainers, MIT, published 2026-12-13) for the workspace component test. jsdom supports Node 26 and lists a development `prepare` script. Dependency build scripts were left disabled. [React Testing Library metadata](https://registry.npmjs.org/@testing-library/react/16.3.3) · [DOM Testing Library metadata](https://registry.npmjs.org/@testing-library/dom/10.4.2) · [jsdom metadata](https://registry.npmjs.org/jsdom/31.3.0)

The push-policy property test uses fast-check 4.9.0 (Nicolas Dubien, MIT, published 2026-07-08, no install lifecycle scripts) with seed `20261218`. The latest release observed when choosing the test dependencies was 5.0.1. It was inside the release-age window at selection. [fast-check registry metadata](https://registry.npmjs.org/fast-check)

The full `pnpm audit` reported six moderate advisories in the existing Stryker dependency tree. The same advisory IDs reproduced against the baseline lockfile. [qs advisory 1](https://github.com/advisories/GHSA-q8mj-m7cp-5q26) · [qs advisory 2](https://github.com/advisories/GHSA-x5fp-wj9c-mxmx) · [qs advisory 3](https://github.com/advisories/GHSA-4mjr-xmp4-gh2g) · [qs advisory 4](https://github.com/advisories/GHSA-6pq8-jhm2-2vcw) · [minimatch advisory 1](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [minimatch advisory 2](https://github.com/advisories/GHSA-c859-jr93-m5j4)

The existing quality tools use the following root pins. Their package manifests declare Windows and Linux support through JavaScript or shipped platform binaries.

| Tool | Pin | Node engine | Declared peer ranges relevant to this workspace | License |
|---|---|---|---|---|
| `@biomejs/biome` | 2.6.11 | `>=14.21.3` | None | MIT OR Apache-2.0 |
| `@stryker-mutator/core` | 10.1.1 | `>=22.0.0` | None | Apache-2.0 |
| `@stryker-mutator/vitest-runner` | 10.1.1 | `>=22.0.0` | Stryker core `10.1.1`, Vitest `>=2.0.0` | Apache-2.0 |
| `@swc/core` | 1.16.2 | `>=10` | Optional `@swc/helpers >=0.5.17` | Apache-2.0 |
| `@vitest/coverage-v8` | 5.1.2 | Unspecified | Vitest `5.1.2`, optional `@vitest/browser` `5.1.2` | MIT |
| `husky` | 9.1.7 | `>=18` | None | MIT |
| `knip` | 6.56.2 | `^20.19.0` or `>=22.12.0` | None | ISC |
| `oxc-parser` | 0.163.0 | `^20.19.0` or `>=22.12.0` | None | MIT |
| `oxlint` | 1.98.0 | `^20.19.0` or `>=22.12.0` | Optional `oxlint-tsgolint` `>=7.0.2008`, `vite-plus` `*` | MIT |
| `vitest` | 5.1.2 | `^22.12.0`, `^24.0.0`, or `>=26.0.0` | Vite `^6.4.0`, `^7.0.0`, or `^8.0.0`. Optional coverage, browser, UI and runtime peers are in the package manifest. | MIT |

### Source checks

`pnpm deps:check` runs Syncpack in strict mode for exact external dependency versions (across `prod`, `dev`, `peer`, `overrides`, `pnpmOverrides`, and `resolutions`) and `workspace:*` links, then dependency-cruiser for import rules. Dependency-cruiser 18.9.1 cannot read the TypeScript 7.0 compiler API. It uses SWC for dependency extraction from TypeScript, while `pnpm typecheck` uses TypeScript 7.1.2 (originally 7.0.2 in Phase 1) for all compiler diagnostics. The dependency fixtures exercise `.ts`, `.tsx` and `.mts`, including dynamic and type-only imports. [Dependency-cruiser TypeScript support](https://github.com/sverweij/dependency-cruiser/blob/main/doc/faq.md#q-does-dependency-cruiser-work-with-typescript-7-the-native-compiler)

SWC 1.16.2 was published on 2026-09-04 and is maintained by `kdy1`. Its pinned platform packages include native Windows and Linux builds. Its postinstall can download a WASM fallback, so pnpm disables it and the boundary check verifies parser loading. The latest release at review, 1.16.31, and the recovered 1.16.22 both failed to load on this Windows machine with `ERR_SWC_NATIVE_CACHE` because they rejected the volume root's ACL. The 1.16.2 native binding loaded and the registry audit reported zero advisories. [Registry metadata](https://registry.npmjs.org/@swc/core/1.16.2) · [Upstream Windows cache issue](https://github.com/swc-project/swc/issues/12442)

`pnpm typecheck` checks the Node source, Playwright, browser source, Vite configuration and Astro projects, with `skipLibCheck: false` in each. On a frozen install, `pnpm exec tsc -p apps/site/tsconfig.json` reproduces upstream declaration errors. Astro 7.5.2 imports `CompilerOptions` and `TypeAcquisition` from the TypeScript package, producing TS2305 with TypeScript 7.0.2/7.1.2. Starlight 0.43.3 reports TS2305 for `RenderResult` from `astro:content` and TS2411 for the `root` locale property. Phase 2 currently sets `skipLibCheck: true` in `apps/site/tsconfig.json` pending owner review and upstream Astro TS 7 support. Astro templates and MDX are exercised by Astro builds and browser tests. [Astro TypeScript 7 tracking](https://github.com/withastro/roadmap/discussions/1321)

### Workspace verification

- Native Windows PowerShell and Ubuntu 24.04 x64 under WSL2 used the official Node binaries, verified against the release checksums. Both reported the four selected tool versions and completed a fresh frozen install with byte-identical manifests and lockfile. Changing the TypeScript pin in a disposable copy produced `ERR_PNPM_OUTDATED_LOCKFILE` and preserved the lockfile on both platforms.
- `pnpm quality` and all 21 Vitest tests passed on both platforms. The affected-build regression first failed because the root build script was missing. It now checks shared source, root TypeScript configuration, and an invalid Git base through `pnpm build --affected --dry`.
- An actual Windows Turbo build in a disposable workspace produced the consumer's `dist/` output. A cached run restored the deleted output. Editing the buildless dependency caused a cache miss and changed the rebuilt output.
- `pnpm knip` passed on Windows. In the Ubuntu WSL2 environment, Knip 6.56.2 hit an Oxc raw-transfer buffer allocation error in both the baseline and this change. `KNIP_DISABLE_RAW_TRANSFER=1 pnpm knip` passed using the parser's alternate transfer mode. The repository keeps its existing Knip command.

### Phase 2 approved exceptions and deltas

- **Stryker temp directory:** `stryker.config.json` uses `"tempDirName": ".stryker-tmp"` (gitignored inside the project root) so mutation runs copy into an in-repo temp directory instead of mutating live source or writing outside the workspace.
- **Icons:** Phase 2 adopts `lucide-react` `1.94.0` (superseding the Phase 1 Phosphor note).
- **Knip site ignore:** `knip.json` ignores `@acme/ui` in `apps/site` because Astro consumes `@acme/ui/tokens.css` through CSS configuration rather than a JS import.
- **UI library updates:** `recharts` `3.11.3` uses the declaration-only patch `patches/@reduxjs__toolkit@2.16.0.patch` to keep `skipLibCheck: false` passing on strict TypeScript 7.1.2; `react-resizable-panels@4.27.6` is recorded in `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`.
- **Site declaration check:** `apps/site/tsconfig.json` temporarily sets `skipLibCheck: true` pending upstream Astro/Starlight TS 7 fixes.
- **Environment validation:** `@t3-oss/env-core` `0.13.11` (MIT, T3 maintainers `nexxel` and `juliusmarminge`, last modified `2026-03-22`, zero runtime dependencies, zero install lifecycle scripts, peer `zod ^3.24.0 || ^4.0.0`) backs `@acme/config` env validation with `emptyStringAsUndefined: false` and safe `onValidationError` messages.
