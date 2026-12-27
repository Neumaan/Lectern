# 23. Share ast-grep rule bodies between TypeScript and Tsx

Status: ready-for-agent

**What to build** — Each guardrail rule that reads both `.ts` and `.tsx` files has one rule body, so the Tsx copy cannot drift and needs no jscpd markers.

**Blocked by** — An owner must approve a change to `sgconfig.yml`, which AGENTS.md protects. The owner approved it on 2026-12-27 and must still review the diff.

An ast-grep rule reads one language, and YAML anchors do not cross rule files. WS-7 of the [config audit](../config-audit.md) therefore ships six rules twice: `brand-literal`, `duration-constant-outside-config`, `hard-coded-locale`, `literal-integration-budget`, `route-literal` and `safe-fetch-budget`, each with a `-tsx` twin. `pnpm dup` runs jscpd at a threshold of 0, so each twin wraps its body in `# jscpd:ignore-start` and `# jscpd:ignore-end` with a comment that links here. `config/ast-grep/rule-twins.test.ts` fails if a twin stops matching its TypeScript rule.

- [x] Prototype `utilDirs` and `languageGlobs` with the installed ast-grep, and pick the one that works. `languageGlobs` works and `utilDirs` does not; see the comment of 2026-12-27 below.
- [x] Map every script file to the Tsx grammar in `sgconfig.yml`, and move every rule to `language: Tsx`.
- [x] Remove the `-tsx` twins, the jscpd markers and `config/ast-grep/rule-twins.test.ts`, then confirm that `pnpm dup` and `pnpm exec ast-grep test --skip-snapshot-tests` pass.

## Comments

On 2026-12-27, WS-7 chose the markers over editing `sgconfig.yml` without an owner. A rule that skipped `.tsx` files would miss copy, budgets and routes in `apps/web/src` and `packages/ui/lib`.

On 2026-12-27, the WS-7 review noted that a util file in `utilDirs` may also declare a `language`, so shared utils might not remove the twins. The other option is `languageGlobs: { tsx: ["*.ts"] }`, which parses `.ts` files with the Tsx grammar, so one Tsx rule covers both. That option also moves every existing `language: TypeScript` rule off `.ts` files, and the Tsx grammar rejects `<T>value` casts. Both options change `sgconfig.yml` and need the owner's approval.

### 2026-12-27 — One Tsx rule reads both `.ts` and `.tsx` files

**Committed on branch `t3/tooling-policy-fixes` (`e333213`). Not merged into `stage`, not pushed.**

- `utilDirs` does not work with ast-grep 0.51.4. A util file must declare a `language`; without one, ast-grep stops with `missing field language`. A util matches only inside rules of its own language. On a scratch copy, a `language: TypeScript` util that `route-literal-tsx` used through `matches` matched none of the Tsx test cases, and a `language: Tsx` util missed all seven `route-literal` cases. Neither case raised an error. Sharing a body this way still needs one util for each language, so the twins stay.
- `languageGlobs` works. `sgconfig.yml` now maps `*.ts`, `*.mts`, `*.cts`, `*.js`, `*.mjs`, `*.cjs` and `*.jsx` to `tsx`, and every rule declares `language: Tsx`. A rule that kept `language: TypeScript` would read no file, so `config/ast-grep/rule-language.test.ts` fails if a rule declares any other language.
- The Tsx grammar rejects `<T>value` casts and a bare `<T>(value) =>` generic, but none exists in the tree. A rule that matches `kind: ERROR` under the Tsx mapping found 0 parse errors across `apps packages tooling tests config playwright.config.ts`. The same rule flagged both forms in a probe file.
- All eight twins are gone: `unsafe-type-assertion`, `reference-directive` and the six with jscpd markers. Each twin's test cases moved into its shared rule's test file, and the two identical `unsafe-type-assertion` sets were merged into one. `ast-grep test` passes 14 of 14. With `route-literal` set back to `language: TypeScript`, its moved JSX case fails.
- Five rules that had no twin now also read `.tsx`: `raw-database-client`, `application-generated-database-id`, `scattered-environment`, `raw-outbound-http` and `branch-on-test-environment`. `ast-grep scan` of the real tree still reports nothing.
- To check coverage, one violation per rule went into `apps/web/src/workspace-client.ts` and `apps/web/src/sign-in.tsx`, before and after the change, and each file was copied back after its scan. Before the change, the `.ts` file reported 13 rules and the `.tsx` file 9. After it, the `.ts` file reports the same 13 and the `.tsx` file 14: the 9 it caught before plus the 5 above. An injection into `apps/site/prepare-worker.mjs` still reports `scattered-environment`, `raw-outbound-http` and `route-literal`.
- Checks: `pnpm quality` exit 0; `ast-grep test` 14 passed; `ast-grep scan` 0 findings; vitest on `tooling/policy`, `config/ast-grep` and `tooling/ci/check-changed.test.ts` 48 of 48; `tsc -b tsconfig.json` exit 0; `pnpm knip`, `pnpm dup` (0 clones) and `pnpm deps:check` pass.

**Not done here.**

- The project owner must review the `sgconfig.yml` diff.

On 2026-12-27, the owner approved landing `t3/tooling-policy-fixes` as one PR of 448 changed lines, over the 400-line limit. It cannot be split: the twin rules can only be deleted together with the `sgconfig.yml` change, and most of the lines are deletions.
