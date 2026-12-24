# 06. Expire temporary copies and define storage accounting

Status: done

**What to build**

Verify temporary-copy expiry and define the rules later workflows use to account for stored bytes.

**Blocked by**

[05. Issue Tenant-scoped object access](05-object-access.md#05-issue-tenant-scoped-object-access)

**Spec coverage**

[Phase 3 stories 18, 19, 20](../spec.md#user-stories)

## Acceptance criteria

- [x] With a controlled clock, test the 24-hour threshold from copy creation. Preserve referenced private originals. An active processing attempt does not extend expiry.
- [x] Specify that a retry creates a new copy from an authorized original or asks for the source again if it is unavailable.
- [x] Define the per-Tenant stored-byte cap, counting durable objects once across references. Reserve bytes before upload acceptance and release them after physical deletion. Bound temporary usage separately. Phase 10 owns enforcement and Phase 15 validates limits against measured use.

## Comments

Verified in `packages/storage/tests/lib/lifecycle.test.ts`: 24-hour TTL clamping on read and write signed URLs, owner-only `createProcessingCopy` from `private-original` only, `SourceRequiredFailure` when the original is unavailable, durable byte counting released only after physical deletion, per-class quota checks with reservation updates on write, and retryable sweep with `@acme/logger` diagnostics.
