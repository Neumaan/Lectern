# 10. Record the Phase 4 gate

Status: ready-for-agent

## What to build

A release maintainer can review a single revision of evidence for the full Phase 4 gate and the handoffs to later phases.

## Blocked by

[04. Publish and apply the Authorship palette](04-publish-authorship-palette.md) · [05. Publish artifact labels and availability](05-publish-artifact-catalog.md) · [06. Roll back settings and preserve pinned versions](06-roll-back-and-preserve-pinned-versions.md) · [07. Accept a signed webhook once](07-accept-signed-webhook-once.md) · [08. Recover event state through reconnect and polling](08-recover-event-state.md) · [09. Exercise generated HTTP and establish the OpenAPI baseline](09-verify-generated-http-contract.md)

## Spec coverage

[Phase 4 stories 27](../spec.md#user-stories)

## TDD seam

The approved built-stack, local authenticated HTTP, event HTTP, and generated contract verification seams.

## Acceptance criteria

- [ ] Record revision, environment, commands, and results for the built-browser and real Postgres cases covering bootstrap independence, publish and replay, recovery, rollback and version pinning, webhook replay, and stream reconnect with polling.
- [ ] Record Schemathesis and the reviewed OpenAPI baseline. Run `pnpm check`, `pnpm knip`, `pnpm dup`, and `pnpm deps:check` and include the applicable real-stack run in the evidence.
- [ ] List hosted storage, deployed staff access, provider webhooks, real job retries, and guest comments as later-phase handoffs in the verification record. Include what was verified and any unimplemented work in the implementation PR description.
