# 08. Specify recovery across Postgres and object storage

Status: done

**What to build**

Define visibility, cleanup and reference rules for operations that touch both Postgres and object storage.

**Blocked by**

[05. Issue Tenant-scoped object access](05-object-access.md#05-issue-tenant-scoped-object-access) · [06. Expire temporary copies and define storage accounting](06-temporary-copy-expiry.md#06-expire-temporary-copies-and-define-storage-accounting)

**Spec coverage**

[Phase 3 stories 24, 25, 26](../spec.md#user-stories)

## Acceptance criteria

- [x] Define how an object becomes accessible only after its reference commits. Describe cleanup of abandoned uploads and logical access denial before retryable physical deletion.
- [x] Preserve objects referenced by any valid saved revision or reusable asset. Phase 14 sets final-reference retention.
- [x] Assign Phase 10 abandoned-upload verification and Phase 13 failed-publication verification. The previous published revision remains available when replacement publication fails.

## Comments

Recorded in `.scratch/phase-3-database-and-storage/spec.md#object-storage-lifecycle` with ownership assigned to Phase 10 (abandoned-upload recovery), Phase 13 (failed replacement publication and live revocation), and Phase 14 (final-reference retention). Logical access denial before retryable physical deletion is verified in `packages/storage/tests/lib/lifecycle.test.ts`.
