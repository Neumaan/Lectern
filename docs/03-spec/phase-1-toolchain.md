# Phase 1 root toolchain

The root manifest pins Node.js 26.15.1 LTS, pnpm 12.29.0, TypeScript 7.1.2, and Turborepo 2.11.16. `pnpm-workspace.yaml` discovers `apps/*` and `packages/*`, enforces engine compatibility, and fails when a script would need stale dependencies reinstalled. `pnpm install --frozen-lockfile` uses the root lockfile.

Phase 2 moved the compiler pin to TypeScript 7.1.2 so Storybook can read component types for Controls and Docs. [TypeScript registry metadata](https://registry.npmjs.org/typescript/7.1.2) · [Storybook TypeScript integration](https://storybook.js.org/docs/configure/integration/typescript)

`pnpm build` runs Turbo's workspace build graph. Buildless workspace packages participate through manifest dependencies, so edits to their source affect consuming builds. Turbo caches `dist/` outputs locally. The root TypeScript configurations, `packages/local-stack/index.ts`, `pnpm-workspace.yaml`, and the declared build environment variables participate in build hashing. Development and production server tasks are persistent and uncached.

## Package review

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

## Source checks

`pnpm deps:check` runs Syncpack in strict mode for exact external dependency versions (across `prod`, `dev`, `peer`, `overrides`, `pnpmOverrides`, and `resolutions`) and `workspace:*` links, then dependency-cruiser for import rules. Dependency-cruiser 18.9.1 cannot read the TypeScript 7.0 compiler API. It uses SWC for dependency extraction from TypeScript, while `pnpm typecheck` uses TypeScript 7.1.2 (originally 7.0.2 in Phase 1) for all compiler diagnostics. The dependency fixtures exercise `.ts`, `.tsx` and `.mts`, including dynamic and type-only imports. [Dependency-cruiser TypeScript support](https://github.com/sverweij/dependency-cruiser/blob/main/doc/faq.md#q-does-dependency-cruiser-work-with-typescript-7-the-native-compiler)

SWC 1.16.2 was published on 2026-09-04 and is maintained by `kdy1`. Its pinned platform packages include native Windows and Linux builds. Its postinstall can download a WASM fallback, so pnpm disables it and the boundary check verifies parser loading. The latest release at review, 1.16.31, and the recovered 1.16.22 both failed to load on this Windows machine with `ERR_SWC_NATIVE_CACHE` because they rejected the volume root's ACL. The 1.16.2 native binding loaded and the registry audit reported zero advisories. [Registry metadata](https://registry.npmjs.org/@swc/core/1.16.2) · [Upstream Windows cache issue](https://github.com/swc-project/swc/issues/12442)

`pnpm typecheck` checks the Node source, Playwright, browser source, Vite configuration and Astro projects, with `skipLibCheck: false` in each. On a frozen install, `pnpm exec tsc -p apps/site/tsconfig.json` reproduces upstream declaration errors. Astro 7.5.2 imports `CompilerOptions` and `TypeAcquisition` from the TypeScript package, producing TS2305 with TypeScript 7.0.2/7.1.2. Starlight 0.43.3 reports TS2305 for `RenderResult` from `astro:content` and TS2411 for the `root` locale property. Phase 2 currently sets `skipLibCheck: true` in `apps/site/tsconfig.json` pending owner review and upstream Astro TS 7 support. Astro templates and MDX are exercised by Astro builds and browser tests. [Astro TypeScript 7 tracking](https://github.com/withastro/roadmap/discussions/1321)

## Workspace verification

- Native Windows PowerShell and Ubuntu 24.04 x64 under WSL2 used the official Node binaries, verified against the release checksums. Both reported the four selected tool versions and completed a fresh frozen install with byte-identical manifests and lockfile. Changing the TypeScript pin in a disposable copy produced `ERR_PNPM_OUTDATED_LOCKFILE` and preserved the lockfile on both platforms.
- `pnpm quality` and all 21 Vitest tests passed on both platforms. The affected-build regression first failed because the root build script was missing. It now checks shared source, root TypeScript configuration, and an invalid Git base through `pnpm build --affected --dry`.
- An actual Windows Turbo build in a disposable workspace produced the consumer's `dist/` output. A cached run restored the deleted output. Editing the buildless dependency caused a cache miss and changed the rebuilt output.
- `pnpm knip` passed on Windows. In the Ubuntu WSL2 environment, Knip 6.56.2 hit an Oxc raw-transfer buffer allocation error in both the baseline and this change. `KNIP_DISABLE_RAW_TRANSFER=1 pnpm knip` passed using the parser's alternate transfer mode. The repository keeps its existing Knip command.

## Phase 2 approved exceptions and deltas

- **Stryker temp directory:** `stryker.config.json` uses `"tempDirName": ".stryker-tmp"` (gitignored inside the project root) so mutation runs copy into an in-repo temp directory instead of mutating live source or writing outside the workspace.
- **Icons:** Phase 2 adopts `lucide-react` `1.94.0` (superseding the Phase 1 Phosphor note).
- **Knip site ignore:** `knip.json` ignores `@acme/ui` in `apps/site` because Astro consumes `@acme/ui/tokens.css` through CSS configuration rather than a JS import.
- **UI library updates:** `recharts` `3.11.3` uses the declaration-only patch `patches/@reduxjs__toolkit@2.16.0.patch` to keep `skipLibCheck: false` passing on strict TypeScript 7.1.2; `react-resizable-panels@4.27.6` is recorded in `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`.
- **Site declaration check:** `apps/site/tsconfig.json` temporarily sets `skipLibCheck: true` pending upstream Astro/Starlight TS 7 fixes.
- **Environment validation:** `@t3-oss/env-core` `0.13.11` (MIT, T3 maintainers `nexxel` and `juliusmarminge`, last modified `2026-03-22`, zero runtime dependencies, zero install lifecycle scripts, peer `zod ^3.24.0 || ^4.0.0`) backs `@acme/config` env validation with `emptyStringAsUndefined: false` and safe `onValidationError` messages.
