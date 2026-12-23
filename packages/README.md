# Package layout

Copy `example/` when starting a package. Its public API lives in `index.ts`, implementation in `lib/` and tests in `tests/`.

Import a package by its declared root export. Expose a small public API and avoid barrels that re-export private implementation modules.

Keep implementation dependencies within their package. Applications depend on packages, and packages never depend on applications or reach into another package's implementation or tests.

Test packages through the same root entry their consumers use. A package's tests may share fixtures within its own `tests/` directory. Mirror implementation paths there when a private file needs its own behavior cases.

Run `pnpm lint:boundaries` to check import direction, entry points and cycles.
