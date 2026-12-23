# Object storage lifecycle

`@acme/storage` owns the object contract below. Live R2 behavior is verified in Phase 5; Phase 3 proves the contract with the approved provider fake. [Phase 3 spec](../../.scratch/phase-3-database-and-storage/spec.md) · [Source retention](import-export.md#source-retention)

## Object classes and keys

Keys are server-assigned, opaque and tenant-scoped: `TenantId/ObjectClass/opaque`. A replacement always receives a new key, so an old key never starts serving new bytes. Clients never choose keys.

| Class | Guest visibility | Lifecycle |
|---|---|---|
| `private-original` | Never | Private while a saved revision or reusable asset references it |
| `temporary-processing` | Never | Expires 24 hours after creation |
| `generated-media` | Only through a published snapshot | Private to the Tenant |
| `reusable-asset` | Only through a published snapshot | Private to the Tenant |
| `export` | Only when the grant includes download | Regenerated from an authorized revision |
| `published-snapshot` | Active Share grant | Reached only through the share route |

## Access

- Signed access is issued only after authorization. Owner access requires the matching Tenant and ownership; an expired entitlement may still read or delete but not edit.
- A guest read is allowed only for a `published-snapshot` (or an `export` when the grant includes download). Private originals are never guest-visible.
- Every new guest object request resolves the current Share grant from the database. A previously signed URL, cache entry or remembered grant does not bypass revocation. Phase 13 proves the live revocation path.
- Signed URL lifetimes are set by the first signing workflow. `@acme/storage` validates a positive lifetime up to 24 hours.

## Temporary copies

- Temporary processing copies expire exactly 24 hours after creation. An active processing attempt does not extend the deadline.
- A retry creates a fresh copy from an authorized original. If the original is unavailable, the workflow reports that the source is needed again instead of retrying an expired copy.
- Cleanup removes expired temporary copies and never removes a referenced private original.

## Visibility across Postgres and object storage

- An object becomes accessible only after its database reference commits. A file written before its record commits stays unreferenced and is eligible for cleanup.
- An abandoned upload stays inaccessible until the owning workflow records it. Phase 10 proves abandoned-upload recovery.
- Deletion ends logical access first and then retries physical object deletion. A storage failure therefore cannot restore access.
- An object referenced by any valid saved revision or reusable asset is preserved. The owning workflow enforces reference safety, and Phase 14 decides retention after the final reference disappears.
- A failed replacement publication preserves the previous published revision. Phase 13 proves this path.

## Accounting

- Each durable object counts once per Tenant across every reference.
- Uploads reserve capacity before acceptance and release it only after physical deletion.
- Temporary processing copies have a separate usage cap.
- Phase 3 defines the rules. Phase 10 enforces them with uploads, and Phase 15 validates measured use against the configured limits.
