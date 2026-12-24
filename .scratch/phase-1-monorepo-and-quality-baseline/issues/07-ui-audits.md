# Accessibility, visual and performance evidence

Status: done

Blocked by: 05.

Run axe and keyboard/responsive checks on the built routes. Configure platform-specific screenshot approval, Lighthouse sampling and transfer budgets (T27–T30).

See the [Phase 1 spec](../spec.md#phase-1--monorepo-and-quality-baseline) for the implementation contracts and requirement-to-test matrix.

## Comments

- Run `pnpm exec playwright install chromium` and `pnpm test:ui` from the root. The command builds and audits all three entry routes through the local Playwright stack. Source CI checks the audit policies through `pnpm quality`.
- Review screenshot candidates under `test-results/`. Each failure names the candidate and its expected baseline under `tests/e2e/ui.e2e.ts-snapshots/`. Commit only owner-approved images for the matching platform. Record the OS build, system fonts and Playwright Chromium version with the approved images. The suite uses UTC, en-US, one device pixel per CSS pixel, fixed media preferences and zero intentional pixel tolerance.
- Compare the three Lighthouse samples per route in `reports/ui/lighthouse/manifest.json` and inspect diagnostics in the HTML reports and `.lighthouseci/assertion-results.json`. The mobile profile uses 360 × 800 CSS pixels, 150 ms simulated RTT, 1638.4 Kbit/s and 4× CPU slowdown. Transfer reports under `test-results/` include separately gzipped first-party scripts, including inline scripts, and observed third-party and total response bytes.
- The initial budget settings and unapproved platform-specific screenshot baselines require owner review before committing baselines. `apps/web/vite.config.ts:74` enables `react({ compiler: true })`, and `.scratch/phase-1-monorepo-and-quality-baseline/spec.md#phase-1-root-toolchain` records both React Compiler memoization evidence and `rollup-plugin-visualizer` (`reports/bundle/workspace.html`).
- Follow-up hardening: `tests/e2e/ui.e2e.ts` now clamps negative `request.sizes()` values (`Math.max(0, ...)`) when summing transfer bytes, and verifies keyboard focus (`tabTo`) and Enter recovery on `"Reload workspace"` for the interrupted workspace download case. `config/ui-routes.ts` ignores underscore-prefixed private files and directories in `publishedRoutes` (covered in `config/ui-routes.test.ts`). `config/lighthouserc.cjs` budgets were verified unchanged (`performance >= 0.95` median, `accessibility 1.00` pessimistic, `best-practices >= 0.95` pessimistic, public `seo >= 0.95` pessimistic, `LCP <= 2500`, `CLS <= 0.1`, `TBT <= 200`).
