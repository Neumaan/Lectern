# Security, hooks and source CI

Status: done

Blocked by: 06.

Wire read-only staged checks, commit convention, redacted secret scans, lockfile advisories and workflow validation. Preserve stage-only promotion and record the missing hosted verification when applicable (T31–T34).

See the [Phase 1 spec](../spec.md#phase-1--monorepo-and-quality-baseline) for the implementation contracts and requirement-to-test matrix.

## Comments

2026-12-19: Hardened Ticket 08 files (local verification only; hosted GitHub branch protection and PR checks remain unverified because no remote is configured):

- `tooling/push-policy.ts` & `tooling/push-policy.test.ts`: split lines on `/\r?\n/u` and trim/split fields on `/\s+/u` so Windows CRLF input and stray whitespace behave identically to LF input; added CRLF/whitespace regression test (covers 3-field CRLF `refs/heads/main`, tabs, leading/trailing spaces, and CRLF-only/stage inputs).
- `tooling/security.e2e.ts`: removed the silent `if (existsSync(preCommit))` guard (and unused import) so a missing `.husky/pre-commit` fails loudly via `readFileSync`, and tightened both `zizmor` invocations to `--offline --strict-collection --collect=workflows --`. Kept `node:test` instead of migrating to Vitest: `P1-TEST-02` specifies Vitest for unit/integration tests, whereas `security.e2e.ts` invokes external binaries (`gitleaks`, `actionlint`, `zizmor`) and Vitest's default `include` skips `*.e2e.ts`, so migrating without editing `package.json` would break `pnpm test:security`.
- `.github/workflows/complexity.yml`: added `timeout-minutes: 5` to the `promotion` job and hardened `Scan pull request history` with explicit `shell: bash`, failing loudly on missing/all-zero `HEAD_SHA` and falling back to `$HEAD_SHA` when `BASE_SHA` is missing/all-zero instead of passing an invalid `..$HEAD_SHA` range. Existing `persist-credentials: false`, SHA-pinned actions, SHA-256 verified downloads, minimal `permissions`, and `.github/dependabot.yml` (`target-branch: stage`, weekly schedule, 7-day cooldown) all pass `actionlint` and `zizmor --offline --strict-collection` with 0 findings.
- `.husky/pre-commit`, `.husky/pre-push`, `.husky/commit-msg`: confirmed LF-only line endings (no CRLF) and strict failure propagation (`pre-push` runs `node tooling/push-policy.ts || exit $?` then `pnpm check && pnpm knip && pnpm dup && pnpm deps:check`; note `pnpm check` already includes `pnpm deps:check`, so it runs twice, which is harmless).
- Recommended `package.json` updates for coordinator (not edited here):
  - `lint-staged`: include `config` in the lint glob (`{apps,packages,tooling,tests,config}/**/*.{cjs,cts,js,jsx,mjs,mts,ts,tsx}`), add `--type-aware` to `oxlint --deny-warnings`, and add `ast-grep scan` for `./playwright.*.ts` (note `quality` scans `playwright.config.ts` and `playwright.setup.ts`; decide whether `playwright.*.e2e.ts` / `playwright.*.test.ts` should match too). Also consider extending `oxfmt --check` in `lint-staged` to staged `.github/**` and root config files.
  - `test:security`: if migrating `tooling/security.e2e.ts` to Vitest is preferred for consistency with `P1-TEST-02`, update `"test:security"` to `"vitest run tooling/security.e2e.ts"` alongside the import change (it will not run inside `pnpm test:quality` because default `include` excludes `*.e2e.ts`).
- Verification (Node `v26.15.1`, `gitleaks 8.30.1`, `osv-scanner 2.7.0`, `actionlint 1.7.12`, `zizmor 1.33.1`):
  - `pnpm exec vitest run tooling/push-policy.test.ts tooling/promotion.test.ts` — 2 files, 6 tests passed.
  - `pnpm workflows:check` — passed (`actionlint` clean; `zizmor` 0 findings on `dependabot.yml` and `complexity.yml`).
  - `pnpm test:security` — 2/2 passed.
  - `pnpm exec oxlint --type-aware --deny-warnings tooling/push-policy.ts tooling/push-policy.test.ts tooling/promotion.test.ts tooling/security.e2e.ts` — 0 warnings, 0 errors.
  - `pnpm exec oxfmt --check .github tooling/push-policy.ts tooling/push-policy.test.ts tooling/promotion.test.ts tooling/security.e2e.ts` — 7/7 formatted.
