# D-015 — Toolchain and hosting

- **Grade:** C — confirmed in grilling rounds 2 and 4
- **Evidence:** `00-grilling-decision-log.md` §4 and §8.1
- **Status:** accepted

## Decision

TypeScript 7 is the sole compiler and typechecker. Local checks and CI use the same toolchain. Use explicit `.ts` extensions for internal TypeScript source imports and workspace package names across package boundaries. Keep TypeScript path aliases out of the workspace. Linting uses oxlint with `oxlint-tsgolint`. Formatting uses oxfmt. The frontends are Astro and Vite, hosted on Cloudflare. Hosted PostHog provides product analytics and flags.

## Consequences

Prettier is not used. Self-hosted analytics are not used. Tooling choices from the research set that were not graded are excluded.
