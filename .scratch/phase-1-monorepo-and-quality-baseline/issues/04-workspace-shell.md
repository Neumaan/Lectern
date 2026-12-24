# Workspace routing

Status: done

Blocked by: 01.

Build the Vite/React workspace with TanStack Router at `/app`. Check direct navigation, refresh, a recoverable error state and a missing route or asset (T04, T10, T27).

See the [Phase 1 spec](../spec.md#phase-1--monorepo-and-quality-baseline) for the implementation contracts and requirement-to-test matrix.

## Comments

- **2026-12-19 (Ticket 04 review & typecheck coverage):**
  - Added `"vite.config.test.ts"` to `apps/web/tsconfig.node.json` (flagged for human review per `AGENTS.md` since it is a `tsconfig*.json` file) so `pnpm typecheck` no longer skips it.
  - Fixed the 9 strict TypeScript errors uncovered in `apps/web/vite.config.test.ts`: allowed explicit `undefined` on `Request.url` / `Request.method` for `exactOptionalPropertyTypes`, added an `isPlugin` type guard for `workspacePlugin` and plugin-list assertions, and added `""` to the invalid `VITE_PUBLIC_SITE_ORIGIN` test cases.
  - Kept `<a href="/app">Slides</a>` in `apps/web/src/workspace-screen.tsx:23` instead of switching to TanStack Router's `<Link>`: `WorkspaceScreen` is rendered standalone without a router in `workspace-screen.test.tsx` and `main.test.tsx` (`<WorkspaceUnavailable />`), and a plain anchor avoids speculative router plumbing while giving error states a full reload back to `/app`.
  - Audited `apps/web/vite.config.ts` with no code changes required: explicit `VITE_PUBLIC_SITE_ORIGIN=""` fails closed (throws rather than falling back), `/app` rewrites for `GET`/`HEAD`, `/app/` rewrites for `GET`/`HEAD` accepting `text/html`, and `/app/missing.js` or `%2e`-encoded paths (e.g., `/app/foo%2e%2e`) are left untouched so missing assets are not masked as HTML. `react({ compiler: true })` and `appType: "mpa"` build cleanly.
  - Documented `/app/missing` in `apps/web/src/main.e2e.ts`: the history fallback serves `index.html` with HTTP 200 and TanStack Router renders `"Page not found"` (`PageNotFound`) with a link back to `/app`, while missing asset requests bypass the fallback and return 404.
