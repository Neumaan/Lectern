# Revision-specific evidence and review

Status: ready-for-human

Blocked by: 06, 07, 08.

Run full coverage and mutation before deriving changed-file scores. Capture revision, base, tool versions, red/green outputs, gate results and limitations. Run standards and spec reviews and record unresolved owner or hosted checks (T23–T26).

See the [Phase 1 spec](../spec.md) for the implementation contracts and requirement-to-test matrix.

## Comments

### 2026-12-19 ticket-by-ticket hardening, strict configs, and repo restructuring (uncommitted on `stage` atop `eb312b5`)

- **Structure reorganized:** Moved `tooling/` into `tooling/{stack,evidence,policy,security}/`, moved extra root Playwright files into `tests/playwright/` and `tests/e2e/` (keeping `playwright.config.ts` at root for auto-discovery), and placed the approved `astro:content` fake at `tests/fakes/astro-content.ts` (+ test). Updated `package.json`, `tsconfig*.json`, `stryker.config.json`, `.dependency-cruiser.cjs`, `.husky/pre-push`, `sgconfig.yml`, and internal imports.
- **Strict config tightening:** `.oxlintrc.json` now enforces **211 type-aware rules** (`0` warnings / `0` errors across `67` files); `sgconfig.yml` adds `languageGlobs` so `ast-grep` scans `.js`/`.mjs`/`.cjs`/`.jsx` with zero YAML clones; `apps/web/tsconfig.node.json` now includes `vite.config.test.ts`; `.syncpackrc.json` enables `strict: true` and exact `overrides`/`pnpmOverrides`/`resolutions`; `turbo.json` tracks `pnpm-workspace.yaml` in `globalDependencies`; `package.json` `lint-staged` now runs `--type-aware` and covers `config/`, `tests/`, and `playwright.config.ts`.
- **Verified passing (Node `v26.15.1`, pnpm `12.29.0`):** `format:check` (`114` files), `lint` (`67` files, `211` rules), `deps:check` (`syncpack` strict + `depcruise` `95` modules / `204` deps), `quality`, `knip`, `dup` (`0` clones across `84` files), `workflows:check`, `test:security` (`2/2`), `security:check` (`0` leaks, `0` advisories), `test:quality` (`34` files / `185` tests + `7/7` `ast-grep` suites), `test:coverage` (`34` files / `185` tests), `build` (`3/3`, `@acme/api` bundled with zero `.ts`/`@acme/*` imports), and `test:e2e` (`11/11`).
- **`typecheck`:** `0` first-party TS errors across all configured projects; still exits `1` on upstream `apps/site` `node_modules` declarations under `skipLibCheck: false`.
- **Pending after committing this working tree:** Re-run full `pnpm test:mutation` + `node tooling/evidence/local-evidence.ts 3adb14d` on a clean committed tree (previous `91.09%` / `92.86%` numbers belong to `f4ee549`), re-run `pnpm test:ui` (owner review of `11` Windows + Linux screenshot baselines and budgets), Linux re-run, and GitHub remote / `main` branch protection (`G12`). Note `config/lighthouserc.{cjs,test.mjs}` remain unchecked JS files in `tsconfig.json`, and `tooling/security/security.e2e.ts` remains standalone `node:test`.

### 2026-12-18 local verification and two-axis review (code revision `f4ee549`)

- **Tested code revision:** `f4ee549` (branch `stage`)
- **Comparison base:** `3adb14da0cedffeb8353e50a7270104b76bb65fa67ae3189a4d6d99acf33dad3` (`3adb14d`)
- **Environment & toolchain:** Windows 10 (`win32 x64 10.0.26300`), Node.js `26.15.1` (`engines.node: 26.15.1`; host default `v26.13.1` bypassed via verified `26.15.1` binary), pnpm `12.29.0`, TypeScript `7.0.2`, Vitest `5.1.2`, Stryker `10.1.1`.

#### Passing local gates (observed at `f4ee549` or prior `a41437a` where noted)

- `pnpm install --frozen-lockfile` (`a41437a`): exit `0`
- `pnpm format:check` (`f4ee549`, 110 files including `.github`, `.oxfmtrc.json`, `.oxlintrc.json`): exit `0`
- `pnpm lint` (`f4ee549`, 59 files, 177 rules, 0 warnings / 0 errors): exit `0`
- `pnpm deps:check` (`f4ee549`, `syncpack` + `depcruise` over 93 modules / 201 dependencies): exit `0`
- `pnpm quality` (`f4ee549`, `complexity.ts`, `test-policy.ts`, `ast-grep`, `ui-routes.ts`): exit `0`
- `pnpm dup` (`f4ee549`, `jscpd` threshold `0`, 82 files): exit `0` (`0` clones)
- `pnpm knip` (`f4ee549`): exit `0`
- `pnpm test:quality` (`f4ee549`): `33` Vitest files / `167` tests + `6` `ast-grep` test suites passed (`0` failed)
- `pnpm test:coverage` (`f4ee549`): `33` files / `167` tests passed; **F5 changed-branch coverage: `92.86%` (`234/252`, min `90%`)**
- `pnpm test:mutation` (`f4ee549`): `21` mutated files, `1,129` killed, `26` timeout, `89` survived, `24` no-cov, `3` runtime errors in full run; **F4 changed-file mutation coverage: `91.09%` (`1155/1268`, min `90%`)** (`node tooling/local-evidence.ts 3adb14d` exited `0`)
- `pnpm security:check` (`a41437a`, `gitleaks` + `osv-scanner`): exit `0` (`0` leaks, `0` advisories)
- `pnpm workflows:check` (`a41437a`, `actionlint` + `zizmor`): exit `0`
- `pnpm test:security` (`a41437a`): `2/2` passed
- `pnpm build` & `pnpm test:e2e` (`a41437a`): `3/3` apps built (`@acme/api`, `@slides/web`, `@slides/site`); `11/11` Chromium smoke tests passed (`/` 4321, `/help` 4321, `/app` 5173, `GET /healthz` 3000)

#### Two-axis `$code-review` summary (`3adb14d..a41437a`, fixes landed in `f4ee549`)

- **Standards axis:** Flagged `.toBeTruthy()`/`toBeDefined()`/`toBeFalsy()` in `apps/web/src/main.test.tsx` and `apps/web/vite.config.test.ts` (fixed in `f4ee549`), `Date.now()` in `tooling/stack-lifecycle.test.ts` (fixed in `f4ee549`), inline `vi.mock("astro:content")` in `apps/site/src/content.config.test.ts` (third-party virtual module alongside unmocked `content.config.test.mjs`), raw `fetch` in `apps/site/src/content.config.test.mjs` (`@acme/http` deferred to Phase 2), and aggregate PR size / protected config edits (authorized on `stage` for human review).
- **Spec axis:** Flagged missing suppression-directive check and `@slides/` mock prefix in `tooling/test-policy.ts`, missing `playwright.*.e2e.ts` / `playwright.*.test.ts` in `dup`, and omitted `.github`/`.oxfmtrc.json`/`.oxlintrc.json` in `format:check`. Of these, `@slides/`, `dup`, and `format:check` were fixed in `f4ee549`, while suppression-directive enforcement was only partially fixed there (`oxlint-disable`, written-reason requirement, and real issue URL validation are tracked in Ticket 06). Retained remaining items for subsequent slices or owner confirmation: `.mjs`/computed `env` detection in `env.yml`, full-suite `collectReports` / F6 / F7 automation in `tooling/local-evidence.ts`, `test:security` using `node --test`, and previously authorized `packages/example` + `engines.node: 26.15.1` + `docs/wiki/`.

#### Remaining human / hosted blockers before Phase 1 closure

1. **Independent TypeScript check (`pnpm typecheck`, `skipLibCheck: false`):** Non-site projects pass (`0` first-party errors), while `apps/site` fails with `76` upstream declaration errors inside `node_modules` (`astro@7.5.2`, `@astrojs/starlight@0.43.3`, `rehype-expressive-code@0.44.4`, `unstorage@1.17.6`). Kept strict per owner instruction (`docs/wiki/phase-1-quality.md`).
2. **UI visual baselines & budget sign-off (`pnpm test:ui`):** On `a41437a`, `20` UI/axe/Lighthouse/transfer tests passed (all `9` Lighthouse samples across `/`, `/help`, `/app`), while `11` screenshot tests failed as expected because Windows baselines (`tests/e2e/ui.e2e.ts-snapshots/*-win32.png`) and initial protected UI budgets await owner review. Linux screenshot baselines also require a Linux capture.
3. **Linux re-verification:** Earlier Linux/WSL2 frozen install, build, and dependency checks ran at `603d069`; re-run on the final `stage` commit.
4. **Protected config review & GitHub promotion (`G12`):** Protected files (`tsconfig*.json`, `stryker.config.json`, `knip.json`, `.dependency-cruiser.cjs`, `.github/**`, `package.json` thresholds) await owner review; hosted `Promotion branch` / `Source quality` checks and `main` ruleset enforcement await configuring a GitHub remote and initial `main` branch.
