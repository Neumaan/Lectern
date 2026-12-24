# 05. Publish artifact labels and availability

Status: ready-for-agent

## What to build

An operator can change catalog labels and availability, and workspace users see the published catalog or its intentional empty state.

## Blocked by

[02. Publish a display-name change exactly once](02-publish-display-name-exactly-once.md#02-publish-a-display-name-change-exactly-once)

## Spec coverage

[Phase 4 stories 17–18](../spec.md#user-stories)

## TDD seam

Local authenticated Fastify commands, public bootstrap, and the built workspace browser.

## Acceptance criteria

- [ ] Publish a changed label while retaining the stable type key. Verify the bootstrap returns the same key with the new label, and the next workspace load displays it.
- [ ] Publish a candidate that hides a type. Assert hidden types are omitted from the public projection.
- [ ] Publish a candidate with zero available types. Assert a successful empty catalog and a clear workspace empty state distinguishable from the settings error and retry state. Availability stays scoped to the catalog and future new creation.
