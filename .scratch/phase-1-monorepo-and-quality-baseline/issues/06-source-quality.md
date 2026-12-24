# Source quality and structural policies

Status: done

Blocked by: 01, 02, 03, 04, 05.

Wire read-only formatting, type-aware lint, strict independent typecheck, Knip, duplication, version consistency and executable structural policies. Prove rejection of isolated violations (T14–T22, T35).

See the [Phase 1 spec](../spec.md#phase-1--monorepo-and-quality-baseline) for the implementation contracts and requirement-to-test matrix.

## Comments

- **Ticket 06 hardening complete (within strict file ownership):**
  - `tooling/test-policy.ts` (195 lines), `tooling/test-policy.test.ts`, `tooling/test-policy-rules.test.ts`:
    - Extended `suppression` regex with `oxlint-disable(?:-next-line|-line)?`.
    - Tightened `linkedIssue` to reject bare `http://`/`https://` and dotless hosts (`/#\d+\b|https?:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[:/?#]\S*)?/iu`).
    - Added `validSuppression` requiring a written reason (at least 2 alphabetic words after stripping the directive, issue ref/URL, and `lint/...` rule token) alongside the linked issue, matching `AGENTS.md`.
    - Added `isTautologicalExpect`/`literalKey` and `isConstantExpect` (keeping `CallExpression` complexity ≤ 10) to reject identical literal expectations (`toBe`/`toEqual`/`toStrictEqual`) such as `expect(false).toBe(false)`, `expect(1).toBe(1)`, `expect("true").toBe("true")`, `expect(null).toBe(null)`, `expect(undefined).toBe(undefined)` without double-reporting `expect(true).toBe(true)`.
  - `config/ast-grep/rules/*.yml` & `config/ast-grep/tests/*.yml`:
    - `env.yml`: added `apps/site/astro.config.mjs` to `ignores`, plus `process?.env`, `process[$ENV]` (`'`, `"`, `` ` ``), `globalThis.process.env`, `globalThis.process[$ENV]`, `globalThis[$PROCESS].env`, `globalThis[$PROCESS][$ENV]`, `import.meta?.env`, and `import.meta[$ENV]`.
    - `http.yml`: added `window.fetch($$$ARGS)`, `window[$FETCH]($$$ARGS)`, `globalThis[$FETCH]($$$ARGS)` (`'`, `"`, `` ` ``), and `export_statement` re-exports of `axios`/`got`.
    - `test-env.yml`: extended `files` to `["apps/**", "packages/**", "tooling/**", "config/**"]` and added `globalThis.process.env.VITEST` / `globalThis.process.env.JEST_WORKER_ID`.
    - Added `assertion-tsx.yml` + `tests/assertion-tsx.yml` (`language: Tsx`, 0 jscpd clones).
    - **Follow-up outside Ticket 06 ownership:** `ast-grep` 0.51.4 rejects `languages:` and companion `-js.yml` rule/test files trigger `jscpd --threshold 0` (6 YAML clones). Dry-running `sgconfig.yml` with `languageGlobs: { typescript: ["*.js", "*.mjs", "*.cjs"], tsx: ["*.jsx"] }` covers all JS/MJS/CJS/JSX files with 0 clones and surfaces one real finding: `apps/site/src/content.config.test.mjs:44` (`raw-outbound-http` on bare `fetch`).
  - `.oxlintrc.json`:
    - Enabled 26 additional clean rules (203 rules total across 59 files, 0 warnings/errors): `jsx-a11y/anchor-ambiguous-text` (completing all 36 `jsx-a11y` rules), 6 `promise/*` rules, 18 `typescript/*` rules, plus `typescript/no-require-imports` scoped via `overrides` to `["**/*.{ts,tsx,mts,cts,js,jsx,mjs}"]` so `.cjs` configs remain valid without `"off"` overrides.
    - Deferred 9 rules that flag existing untouched files outside ownership (reported to coordinator): `typescript/no-invalid-void-type` (7), `promise/prefer-await-to-then` (5), `typescript/require-await` (3), `typescript/prefer-promise-reject-errors` (2), `typescript/consistent-type-imports` (1), `typescript/no-import-type-side-effects` (1), `typescript/no-unsafe-type-assertion` (1), `promise/always-return` (1), and nursery `typescript/no-unnecessary-condition` (1, `tooling/complexity.test.ts:17`).
  - Verified: `vitest` (3 files, 26/26 passed), `ast-grep test --skip-snapshot-tests` (7/7 passed), `ast-grep scan` (0 errors), `pnpm lint` (0 warnings/errors), `node tooling/test-policy.ts` (0), `node tooling/complexity.ts` (0, 67 files), `pnpm dup` (0 clones), `oxfmt --check` (0).
