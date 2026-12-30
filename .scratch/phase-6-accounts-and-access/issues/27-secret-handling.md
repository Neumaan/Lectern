# 27. Keep secrets out of logs, responses and bundles

Status: done

**What to build** — No credential, cookie value, provider subject or server secret appears in logs, responses, Sentry events or browser bundles.

**Blocked by** — None — can start immediately

[Phase 6 · Secret handling](../spec.md#secret-handling) · [Round 2](../decisions.md#round-2-decisions) Q17

- [x] Extend `@acme/logger` redaction to every credential-bearing header or field in the API and workspace server, and test it with recorded log lines.
- [x] Add a built-stack test that reads the built workspace, site and Worker assets and fails on any server-only variable name or a secret-shaped value. Only the Clerk publishable key and public origins may appear.
- [x] Test that sanitized error bodies and Sentry envelopes from failed sign-in, exchange and private calls carry no token or cookie value. Document the rotation steps for the Clerk keys, the Clerk webhook signing secret and the Upstash token in `docs/testing.md`.

## Comments

Do not edit `tooling/security/**`. If the bundle check needs a change there, stop and report it for a human reviewer.

Verified on `t3/p6-27-secret-handling`. `packages/logger/tests/index.test.ts` fails on the old redaction list and passes now. `tests/e2e/bundle-secrets.e2e.ts` found `CLERK_SECRET_KEY`, `CLERK_JWT_KEY` and a PEM header in the workspace Worker bundle, which pulled in `@clerk/backend`. Marking `@acme/auth` side-effect free removes them. `apps/api/src/secret-handling.test.ts` and `apps/web/worker.test.ts` cover failed exchange, private and sign-in calls. Ticket 16 and ticket 24 must keep `CLERK_WEBHOOK_SIGNING_SECRET` and `UPSTASH_REDIS_REST_TOKEN`, or rename them in `tests/playwright/bundle-secrets.ts`.

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: the entry above.
