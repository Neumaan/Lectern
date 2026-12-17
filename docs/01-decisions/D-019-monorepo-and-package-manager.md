# D-019 — Monorepo and package manager

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §13; techstack research set
- **Status:** accepted

## Decision

One pnpm workspace with Turborepo. Internal packages export raw `.ts` source with no build step; Node 26 strips types and Vite/Astro compile `.ts` natively. Docker images use `turbo prune --docker`. Apps import packages; packages never import apps. Root `packages/security` and `packages/errors` are written fresh, not copied from another project.

## Consequences

Use `apps/` for deployable applications and `packages/` for shared source. The main app uses the neutral internal directory `apps/web/`. Each package exposes one public root entry, with `lib/` and `tests/` kept private. Product branding comes from D-001.

No Nx, no separate package-manager lockfile, and no `tsdown` rebuild step for internal packages. `tsdown` is available only when a bundle is actually required.
