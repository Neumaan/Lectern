# 27. Keep secrets out of logs, responses and bundles

Status: ready-for-agent

**What to build** — No credential, cookie value, provider subject or server secret appears in logs, responses, Sentry events or browser bundles.

**Blocked by** — None — can start immediately

[Phase 6 · Secret handling](../spec.md#secret-handling) · [Round 2](../decisions.md#round-2-decisions) Q17

- [ ] Extend `@acme/logger` redaction to every credential-bearing header or field in the API and workspace server, and test it with recorded log lines.
- [ ] Add a built-stack test that reads the built workspace, site and Worker assets and fails on any server-only variable name or a secret-shaped value. Only the Clerk publishable key and public origins may appear.
- [ ] Test that sanitized error bodies and Sentry envelopes from failed sign-in, exchange and private calls carry no token or cookie value. Document the rotation steps for the Clerk keys, the Clerk webhook signing secret and the Upstash token in `docs/testing.md`.

## Comments

Do not edit `tooling/security/**`. If the bundle check needs a change there, stop and report it for a human reviewer.
