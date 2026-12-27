# 09. Keep tenant objects private in R2

Status: ready-for-human

**What to build** — A tenant can access permitted objects while another tenant and the settings reader remain isolated.

**Blocked by** — [01 Start the stack with isolated settings](01-isolate-environments.md)

[Phase 5 · Data and process behavior](../spec.md#data-and-process-behavior) · [Decisions](../decisions.md)

- [x] Exercise the existing public storage contract against approved fixtures and isolated bindings. Verify private write, readback, replacement, expiry and deletion with deterministic keys and clocks.
- [x] Check unauthorized callers receive no signed access and settings credentials cannot address tenant objects. Keep signed URLs out of logs.
- [x] Prove cleanup after both success and failure. Provide a repeatable staging exercise with synthetic objects and bounded calls.

## Comments

`@acme/storage` now includes an R2 adapter for the existing `ObjectStore` contract. It signs path-style Signature Version 4 query URLs for R2's `auto` region with `node:crypto`. The signer reproduces the published Amazon S3 query-authentication example. Object writes, deletes and existence checks go through `@acme/http`, which now accepts binary bodies, `HEAD`, and raw byte responses. Each call has a five-second deadline and is not retried. Signed lifetimes are rounded down to whole seconds, so a URL never outlives the permitted lifetime. Provider failures surface as typed `@acme/http` errors without the URL. A tenant-object binding is refused when it shares a bucket or access key with the settings binding.

The new fixture in `tests/fakes/r2-bucket-server.ts` stands in for an R2 account with bucket-scoped tokens. It serves a request only when the request carries an unexpired query signature from the credentials of the bucket it addresses. The storage service runs over the adapter and fixture with fixed keys and an injected clock. Tests cover write, readback, refusal to overwrite an existing key, replacement under a fresh key and deletion, including a signed read issued before deletion. They also cover signed URL expiry and the 24-hour processing copy. A failed physical delete stays eligible and succeeds on the next sweep. Its log line names the key and error type but never a signed URL, endpoint or credential. Callers without an actor, another Tenant's owner, a non-owner and a guest without a grant all receive `FORBIDDEN`. None of these calls signs a URL or reaches the provider. Settings credentials get 403 for read, write and delete on the tenant-object bucket.

`node tooling/staging/private-objects.ts` is the repeatable staging exercise, documented in [Private tenant objects](../../../docs/testing.md#private-tenant-objects). It writes two synthetic objects under a fresh synthetic Tenant. A run makes at most 15 requests with no retries. It always deletes both keys and reports the failed step and whether cleanup finished. Offline tests cover a full pass with the exact request sequence, a mid-run failure with complete cleanup, and an incomplete cleanup. Running the CLI against the local fixture printed `{"passed":true,"cleanedUp":true,...}`, exit 0, 15 requests and no remaining objects. Without bindings, it exits 1 and lists only the missing field names.

Not verified here: the exercise has not run against real R2. Tickets 12 and 15 own creating the two staging buckets with separate bucket-scoped tokens, loading them from Infisical, and recording the live result. Ticket 08 owns the settings bucket adapter; this exercise reads its credentials as `PUBLIC_SETTINGS_R2_*`. Rename them if ticket 08 chooses different names. No API route serves tenant objects yet. Upload, export and guest workflows in later phases will wire the adapter into the API's validated environment.
