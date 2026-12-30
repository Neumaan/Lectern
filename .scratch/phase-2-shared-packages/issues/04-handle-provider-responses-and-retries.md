# 04: Handle provider responses and retries

Status: done

**What to build:** Give provider callers validated results or safe, typed failures within a bounded request deadline.

**Blocked by:** [03. Recover from a settings failure](03-recover-from-settings-failure.md#03-recover-from-a-settings-failure)

## Acceptance criteria

- [x] Start with a failing public safeFetch test against a local HTTP server. Cover validated JSON and empty 204 responses, invalid JSON and schema mismatch, cancellation, timeout, connection failure and upstream rejection.
- [x] Preserve upstream HTTP status when available. Exclude raw provider bodies and exception messages from the returned error.
- [x] Verify eligible transient GET recovery, at most five total attempts within eight seconds, backoff and Retry-After behavior, and that permanent failures and writes are not replayed. Control timing and jitter in policy tests.

[Phase 2 spec](../spec.md#phase-2-shared-packages)

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `packages/http/tests`.
