# 20. Refuse unsupported methods on workspace RPC routes

Status: ready-for-agent

**What to build** — `/rpc/workspace/*` answers only the HTTP methods the web client uses. Any other method, including TRACE, gets a 405 with an `Allow` header.

**Blocked by** — None (can start immediately)

[Phase 5 · Checks and promotion](../spec.md#checks-and-promotion) · [Decisions](../decisions.md)

- [x] Find which methods the workspace oRPC client sends, and limit the server routes to those. The web client must keep working, shown by the built-stack Playwright suite.
- [x] Add a test that fails on the old behavior: TRACE, PUT and DELETE on a workspace RPC route return 405 with `Allow`, and the handler never runs.
- [x] Turn Schemathesis's `unsupported_method` check back on in the CI command and in `docs/testing.md`, and show a local run passing.

## Comments

On 2026-12-25, Schemathesis 4.36.5 found that every HTTP method on `/rpc/workspace/*`, TRACE included, returned 200. The CI run skips `unsupported_method` until this ticket lands. The project owner decided to fix it in its own ticket.

### 2026-12-25 — Workspace RPC paths accept only GET

**Committed on branch `t3/enable-rpc-method-tests`. Not merged into `stage`, not pushed.**

- The workspace client builds its `RPCLink` with `inferRPCMethodFromContractRouter(contract)`. All five workspace procedures declare `method: "GET"`, so the client sends GET with the input in `?data=`. `@acme/api-contract` now exports `workspaceRpcMethods`, the path-to-method map computed by that same function, and the client link reuses it. The server and client therefore cannot drift.
- `apps/api/src/rpc-routes.ts` runs before the oRPC handler. A request to a `/rpc/workspace/*` path whose method differs from the map gets 405 with `Allow: GET`, an empty body and `cache-control: no-store`, and the procedure never runs. CORS preflight (OPTIONS with the workspace `Origin`) is still answered 204 by `applyCors`, which runs first. Plain OPTIONS without an `Origin` gets 405. Other `/rpc/*` paths are unchanged.
- `apps/api/src/rpc-routes.test.ts` failed on the old code (TRACE, PUT, DELETE, POST, PATCH, HEAD and plain OPTIONS returned 200) and passes now. It counts `PublicSettingsStore.read` calls through the public `publicSettingsStore` option to show the handler never ran, and it checks GET still answers on all five procedures. `packages/api-contract/tests/index.test.ts` checks that `workspaceRpcMethods` equals the methods the client actually sends.
- Tests that called workspace procedures with POST, which the client never sends, now use GET: `index-cors.test.ts` and `apps/web/workspace-access.e2e.ts`. The malformed-input case now sends `?data=%7B` on GET and still gets the sanitized 400.
- Protected files, as approved in principle by the project owner on 2026-12-25 and awaiting review of the diff: `.github/workflows/complexity.yml` and `.github/workflows/nightly.yml` each lose only `--exclude-checks unsupported_method` and the comment that explained it. `tooling/ci/pr-workflow.test.ts` failed until the exclusion was removed and now also fails if any check is excluded. `docs/testing.md` drops the exclusion from the description and from the local command.

**Verified locally on Windows (Node 26.15.1, pnpm 12.29.0).**

- Docker was not running, so Schemathesis ran from a scratch Windows lock of the same pin (`uv pip compile … --python-version 3.12 --python-platform x86_64-pc-windows-msvc --generate-hashes --no-build`, CPython 3.12, wheel hash `57c2b41f…1032`), with `MSYS_NO_PATHCONV=1`. The CI command without the exclusion, against the built API with `APP_PROFILE=local`: 7 of 12 operations selected and tested, Coverage 7 passed, Fuzzing 7 passed, 151 generated, 151 passed, 0 failures, 1 warning (the two `/private/session` operations returned only 401). The same command against a build of the old `index.ts` failed: 5 failures, "Unsupported method TRACE returned 200, expected 405 Method Not Allowed", one per workspace operation.
- `pnpm check` passed (226 files, 716 tests). `pnpm knip`, `pnpm dup` (0 clones) and `pnpm deps:check` (no violations) passed. `pnpm test:e2e` passed 37 of 37 on the built stack, so the web client still loads its settings. `pnpm workflows:check` passed (actionlint 1.7.12, zizmor 1.33.1, no findings, 1 suppressed). Both tools' release archives matched GitHub's asset digests.

**Not done here.**

- The Linux-lock install of Schemathesis was not rerun, because Docker was not running. A hosted run must still show the Compatibility checks and nightly Schemathesis steps passing with `unsupported_method` on.
- The project owner must review the two workflow diffs.
