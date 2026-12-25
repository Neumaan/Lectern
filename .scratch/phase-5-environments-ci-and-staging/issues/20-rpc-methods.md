# 20. Refuse unsupported methods on workspace RPC routes

Status: ready-for-agent

**What to build** — `/rpc/workspace/*` answers only the HTTP methods the web client uses. Any other method, including TRACE, gets a 405 with an `Allow` header.

**Blocked by** — None (can start immediately)

[Phase 5 · Checks and promotion](../spec.md#checks-and-promotion) · [Decisions](../decisions.md)

- [ ] Find which methods the workspace oRPC client sends, and limit the server routes to those. The web client must keep working, shown by the built-stack Playwright suite.
- [ ] Add a test that fails on the old behavior: TRACE, PUT and DELETE on a workspace RPC route return 405 with `Allow`, and the handler never runs.
- [ ] Turn Schemathesis's `unsupported_method` check back on in the CI command and in `docs/testing.md`, and show a local run passing.

## Comments

On 2026-12-25, Schemathesis 4.36.5 found that every HTTP method on `/rpc/workspace/*`, TRACE included, returned 200. The CI run skips `unsupported_method` until this ticket lands. The project owner decided to fix it in its own ticket.
