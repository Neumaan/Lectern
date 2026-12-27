# 23. Share ast-grep rule bodies between TypeScript and Tsx

Status: needs-triage

**What to build** — Each guardrail rule that reads both `.ts` and `.tsx` files has one rule body, so the Tsx copy cannot drift and needs no jscpd markers.

**Blocked by** — An owner must approve a change to `sgconfig.yml`, which AGENTS.md protects.

An ast-grep rule reads one language, and YAML anchors do not cross rule files. WS-7 of the [config audit](../config-audit.md) therefore ships six rules twice: `brand-literal`, `duration-constant-outside-config`, `hard-coded-locale`, `literal-integration-budget`, `route-literal` and `safe-fetch-budget`, each with a `-tsx` twin. `pnpm dup` runs jscpd at a threshold of 0, so each twin wraps its body in `# jscpd:ignore-start` and `# jscpd:ignore-end` with a comment that links here. `config/ast-grep/rule-twins.test.ts` fails if a twin stops matching its TypeScript rule.

- [ ] Add `utilDirs: [config/ast-grep/utils]` to `sgconfig.yml`.
- [ ] Move each shared body into a util in `config/ast-grep/utils/`. Each language's rule becomes its header plus `rule: { matches: <util> }`.
- [ ] Remove the jscpd markers and `config/ast-grep/rule-twins.test.ts`, then confirm that `pnpm dup` and `pnpm exec ast-grep test --skip-snapshot-tests` pass.

## Comments

On 2026-12-27, WS-7 chose the markers over editing `sgconfig.yml` without an owner. A rule that skipped `.tsx` files would miss copy, budgets and routes in `apps/web/src` and `packages/ui/lib`.

On 2026-12-27, the WS-7 review noted that a util file in `utilDirs` may also declare a `language`, so shared utils might not remove the twins. The other option is `languageGlobs: { tsx: ["*.ts"] }`, which parses `.ts` files with the Tsx grammar, so one Tsx rule covers both. That option also moves every existing `language: TypeScript` rule off `.ts` files, and the Tsx grammar rejects `<T>value` casts. Both options change `sgconfig.yml` and need the owner's approval.

On 2026-12-27, the owner approved landing `t3/tooling-policy-fixes` as one PR of 448 changed lines, over the 400-line limit. It cannot be split: the twin rules can only be deleted together with the `sgconfig.yml` change, and most of the lines are deletions.
