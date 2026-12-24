[Phase decisions](decisions.md) · [Roadmap](../../docs/roadmap.md)

# Phase 3 Database and storage

Status: done

[Phase 3 plan](../../docs/roadmap.md#phase-3-database-and-storage) · [Spec 19](#spec-19-tenant-data-and-storage-contracts) · [D-023](decisions.md#d-023--persistence-and-object-storage)

## Phase work

See the [approved Phase 3 specification](#phase-3-database-and-storage) for package boundaries, acceptance evidence and the feature handoffs.

1. Start Postgres 18 in Docker with validated local settings and document the setup and test-data reset. Create separate migration and limited application roles.
2. Build `@acme/db` and the additive migration workflow. Use database-generated IDs, ownership constraints and version checks where needed. Set both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` and add a policy in the same migration for every tenant table.
3. Test authorized reads and writes and cross-tenant denial under the application role. Establish idempotency and the outbox design for writes that publish events, adding tables with their first real use.
4. Define tenant-scoped object paths and signed access. Keep referenced originals private and define 24-hour expiry for temporary processing copies. Map future records to the data ownership table below.

## Problem Statement

Account owners need confidence that their saved work and uploaded files stay private, that overlapping saves preserve the latest committed change, and that a failed upload or publish does not expose incomplete work. Developers need a repeatable local database and clear rules for adding persistence before account, billing, authoring and sharing workflows arrive.

## Solution

Establish a tenant-safe persistence boundary and a shared object storage contract. Prove database behavior on local Postgres 18 and storage behavior through an approved third-party fake. Carry the agreed visibility, retry, and lifecycle rules into the later product workflows that first use them.

## User Stories

1. As a developer, I want a reproducible Docker Postgres 18 setup with validated settings, so that I can work without hosted credentials.
2. As a developer, I want a development-only reset command, so that I can recover local test data safely.
3. As an operator, I want explicit migration execution with separate credentials, so that schema changes happen under the intended role.
4. As a maintainer, I want fresh install, safe reapplication and checked concurrent indexes, so that I can ship additive migrations with evidence.
5. As an Account owner, I want a personal Tenant with its own identity, so that my data has a stable boundary independent of sign-in.
6. As a developer, I want database-generated UUIDv7 IDs, so that every persisted identity uses the same rule.
7. As an Account owner, I want private records accessible only in my Tenant, so that another account cannot read or change them.
8. As a maintainer, I want least-privilege runtime access and enforced RLS, so that ordinary queries cannot bypass isolation.
9. As a developer, I want Tenant-safe references, so that a valid ID cannot accidentally link another account's data.
10. As an operator, I want isolated pooled connection reuse, so that a committed or rolled-back request cannot leave context for the next account.
11. As an Account owner, I want stale writes rejected, so that a concurrent change cannot silently overwrite a saved edit.
12. As an operator, I want bounded database connection behavior and safe diagnostics, so that outages are visible without exposing credentials or blindly repeating writes.
13. As an Account owner, I want workspace bootstrap available during database downtime, so that I can still load public workspace settings.
14. As an operator, I want process-only liveness and pool teardown, so that probes leave database compute idle and shutdown releases connections.
15. As a developer, I want server-assigned Tenant object keys and fresh keys for replacements, so that asset identity remains unambiguous.
16. As an Account owner, I want signed access scoped to authorized objects, so that another account cannot obtain access to my files.
17. As an Account owner, I want the active Share grant checked on new guest object reads, so that revocation ends future guest access and keeps originals private.
18. As an Account owner, I want temporary processing copies expired after 24 hours, so that processing copies have a bounded lifetime.
19. As an Account owner, I want retry to use an authorized original or request it again, so that expired temporary files do not produce an ambiguous failure.
20. As an operator, I want Tenant byte accounting that counts each durable object once, so that upload limits reflect storage actually retained.
21. As an Account owner, I want identical requests to reuse a committed result, so that retrying a request does not cause duplicate effects.
22. As a maintainer, I want changed replay inputs rejected and authorization checked again, so that old results cannot be misapplied or disclosed.
23. As a maintainer, I want atomic business writes and outbox records with repeat-safe delivery, so that events correspond to committed state even when delivery retries.
24. As an Account owner, I want objects visible after their references commit, so that an abandoned upload or failed replacement cannot become visible.
25. As an Account owner, I want deletion to end access before retryable physical cleanup, so that access revocation survives a storage deletion failure.
26. As an Account owner, I want files preserved while saved revisions or reusable assets still reference them, so that editing one Deck cannot break another valid reference.
27. As a reviewer, I want real Postgres and storage-contract evidence, so that I can verify the Phase 3 gate.
28. As a maintainer, I want explicit ownership of later live and feature tests, so that deferred evidence stays attached to a concrete workflow.

## Implementation Decisions

Use the existing buildless workspace package layout. Keep database, credentials, and object-store details on the server. Validate configuration and external inputs at the existing shared boundaries. Follow the repository dependency approval process during implementation. The replay, outbox and versioned-write rules are recorded in [persistence contracts](#persistence-replay-and-outbox-contracts), and the object classes and cross-store lifecycle rules are recorded in [storage lifecycle](#object-storage-lifecycle).

### Persistence and Tenant context

1. Use a versioned test fixture migrated into real local Postgres 18 through the production migration workflow. Use the limited application role and the public persistence boundary to prove UUIDv7 generation, tenant reads and writes, cross-tenant denial, and stale-write rejection. Feature tables arrive with their first use.
2. Give each launch account a personal Tenant with its own ID, owned by its single Account owner. Keep the user and Tenant identities distinct.
3. Scope tenant operations to a transaction with a server-resolved Tenant ID. Deny access without context and prove pooled-connection reuse is isolated, including after rollback.
4. Define and test tenant-scoped object keys, authorization before issuing signed access, and the 24-hour rule for temporary processing copies using an approved storage fake. Exercise the live R2 adapter in Phase 5.
5. Commit business writes and their outbox events together. Delivery can repeat, and consumers handle duplicates by event ID. Add tables and the dispatcher with the first publishing workflow. Phase 4 proves write replay.

### Package boundaries, migration safety and access

1. Use two shared packages. Keep database access, migrations and driver internals in `@acme/db`. Keep object access and provider adapters in `@acme/storage`. Feature specs own their domain operations and record semantics.
2. Enforce same-Tenant references with tenant-aware foreign keys. Verify them and runtime role privileges in real Postgres.
3. Run migrations through an explicit command. Verify fresh installation, safe reruns and the concurrent-index path. Keep liveness independent of database readiness and close the pool on shutdown. Reconcile writes with unknown commit outcomes before replay.
4. Reuse the committed response for a repeated operation key with the same input. Reject changed input for the same key. Concurrent duplicates produce one business effect. Prove the request behavior in Phase 4.
5. Assign opaque keys on the server under the Tenant and object class. Use a new key for a replacement. Start temporary processing expiry when the copy is created. The first signing workflows set concrete URL lifetimes.
6. Expose durable objects after their references commit. Clean up abandoned uploads and retry physical deletion after logical access ends. Phase 10 proves abandoned-upload recovery. Phase 13 proves a failed publication preserves the previous published revision.
7. Enforce the active Share grant on every new guest object request. Phase 13 proves access after revocation is denied even through a previously issued URL or cache path.
8. Include a configurable per-Tenant stored-byte cap in V1. Phase 3 defines what counts, Phase 10 enforces the cap with uploads, and Phase 15 validates the limits.

### Package and deliverable inventory

| Area | Phase 3 scope | Owning follow-on |
|---|---|---|
| Local Postgres | Explicit validated settings, development-only reset, repeatable fresh migration, separate migration and runtime credentials, bounded connection lifecycle and teardown | Phase 5 and Spec 21 verify isolated Neon and deployment behavior |
| `@acme/db` | Database and migration access boundary, private driver and schemas, tenant transactions and RLS, database-issued IDs, integrity and optimistic-concurrency conventions, safe failures and real Postgres proof | Specs 4–11, 13–14 and 18 introduce real schemas and queries with their features |
| Migration safety | Additive reviewed SQL, constraints and RLS in the same migration, concurrent index path and Squawk validation. Document deployment compatibility and backfill conventions | First dependent data migration proves upgrade compatibility; Spec 21 owns execution and application rollback |
| Events and idempotency | Define the persistence rules for receipts, atomic outbox writes and safe retries | Spec 20 and Phase 4 prove replay. The first publisher adds its outbox and delivery path. Specs 5–6 and 10 own financial and job invariants |
| `@acme/storage` | Private object classes, tenant-scoped keys, signed-access policy, temporary expiry contract, approved fake and tests | Phase 5 tests R2. Specs 8–10 own upload, extraction and generated media. Specs 13–14 own exports and guest snapshots |
| Object and record consistency | Define rules for immutable object identifiers, write completion, retry, reference safety, and partial failures | Phase 10 proves failed and incomplete uploads. Phase 13 proves failed publication and replacement. Spec 23 owns unreferenced-source and snapshot purge policy |
| Lifecycle, quotas and recovery | Document object classes and the applicable controls and verification owner for each | Phase 10 proves temporary cleanup and upload limits. Phase 14 and Spec 23 own data requests and retention. Phase 15 and Specs 28–29 own measured budgets and database/object recovery rehearsal |

### Replay scope, quotas and lifecycle

1. Give account provisioning, guest-grant lookup and operator recovery narrowly scoped database operations with their own permission checks when their owning workflows land. Require a resolved Tenant for ordinary tenant data access.
2. Scope replay keys to the operation and trusted caller context. Recheck current authorization before returning a stored result. Provider workflows define their own event-ID scope.
3. Count each durable object once per Tenant across all its references. Reserve capacity before accepting an upload and release bytes after physical deletion. Bound temporary processing usage separately.
4. Expire temporary processing copies 24 hours after creation even when a processing attempt is still active. A retry can create another copy from an authorized original. If the original is unavailable, report that the source is needed again.
5. Keep an object while any valid reference remains, including a saved revision or reusable asset. The owning workflows enforce reference safety. Phase 14 decides retention after the final reference.

### Feature ownership

- Phase 4 and Specs 18 and 20 own persistent runtime configuration history, request context, and idempotency evidence.
- Phase 6 and Spec 4 own account provisioning, identity mapping and preferences. Phase 7 and Specs 5 and 6 own payment records, credit balances and ledger reconciliation.
- Phase 9 and Spec 7 own chat, Artifact and revision persistence, library pagination and search. Phase 10 and Specs 8 and 9 own original and derived assets, reusable references and upload completion.
- Phases 11 and 12 and Specs 10–12 own job durability, slide assets, versioned edits, autosave, restore and fidelity.
- Phase 13 and Specs 13, 14 and 21 own export metadata, published-revision selection, share grants, guest authorization and cache invalidation.
- Phases 14 and 15 and Specs 23, 28 and 29 own deletion verification, backup retention, restore and reconciliation before reopening affected workflows.

## Testing Decisions

Use the public `@acme/db` entry with real Postgres and the limited application role. Exercise migration commands as an operator and connect directly as the limited role when verifying that database enforcement is independent of package filtering. Use the public `@acme/storage` entry with an approved fake for the external provider boundary. Use the existing Fastify liveness and workspace bootstrap seams to prove database independence. These are the seams approved during design review.

Adapt the existing real-stack bootstrap and liveness tests, public Artifact and authorization contract tests, and controlled third-party boundary tests. Start by demonstrating failure for each new behavior. Assert observable results and side effects, including stored versions and access outcomes, with deterministic concurrent coordination and a controlled clock.

| Deliverable | Required evidence |
|---|---|
| Local database workflow | Document how to start Postgres 18 in Docker, supply validated local settings, apply migrations and reset only the development or test database. Start from an empty database, apply the checked-in migration sequence, rerun it with no pending migrations and preserve test data. Prove the separate path for concurrent indexes and run Squawk on the migration SQL. |
| Database roles and tenant context | Run the versioned fixture migration through the same workflow as application migrations. Use the limited role to insert, read and update its Tenant's records. Show that missing context and a second Tenant cannot read or change the records. Reject cross-Tenant foreign keys and show the limited role cannot change schema or bypass isolation. Reuse a pooled connection after commit and rollback and verify there is no context carryover. |
| Identity and concurrent writes | Insert without supplying the primary key and parse the returned Postgres UUIDv7 with the corresponding shared ID schema. Race two writes against the same version and assert exactly one applies, the other reports a stale write, and the saved record has the expected version and winning content. |
| Runtime and failure boundaries | Use validated settings and bounded connection timeouts. Keep the approved single transient suspend retry within safe operations. Exercise database failure through the explicit readiness or test entry point. Keep workspace bootstrap and `/healthz` functional with Postgres absent. Verify pool closure through its owning lifecycle. |
| Object key and access contract | Test the public storage contract using the approved fake and two Tenants. Verify distinct keys for replacement objects, denial of cross-Tenant signed access, and denial when ownership or the required grant is absent. Confirm guest access policy excludes private originals. Verify the 24-hour processing-copy threshold with a controlled clock while referenced originals stay private and available to their owners. |
| Cross-store and delivery rules | Document durable-reference visibility, abandoned uploads, replay, outbox atomicity, retryable physical deletion and reference-safe cleanup. Record the proof owner for each workflow in the inventory. Verify real replay in Phase 4, live adapter behavior in Phase 5, upload recovery in Phase 10, and publication and revocation in Phase 13. |

Use PGlite for compatible data-layer cases and matching Postgres 18 for role, RLS, constraint and concurrency evidence. Routine development and CI use local or disposable infrastructure. Keep the versioned fixture and its data in the test environment. Billing, accounts, artifacts, storage metadata, idempotency and outbox tables arrive with their owning workflows.

## Out of Scope

- Live Neon and R2 staging smoke, which belongs to Phase 5.
- Feature schemas, product persistence endpoints, the first outbox dispatcher, and provider replay, which land with their first workflows.
- Signed URL lifetime values, upload quota enforcement, and guest cache behavior, which the signing, intake and publishing workflows implement.
- Customer data requests, final-reference and backup retention, and recovery rehearsal, which belong to Phases 14 and 15.

## Further Notes

Record the tested revision, environment and commands for the Phase 3 gate. Include the fresh migration and isolation results, the storage contract results, and the repository quality checks in the verification section of the implementation pull request. The approved phase handoffs above identify the provider and workflow evidence due later.

## Implementation Tickets

| Ticket | Blocked by | User stories |
|---|---|---|
| [01. Run local Postgres migrations safely](issues/01-local-postgres-migrations.md#01-run-local-postgres-migrations-safely) | None | 1, 2, 3, 4 |
| [02. Prove Tenant isolation and database-issued IDs](issues/02-tenant-boundary.md#02-prove-tenant-isolation-and-database-issued-ids) | 01 | 5, 6, 7, 8, 9, 10 |
| [03. Reject stale concurrent writes](issues/03-stale-writes.md#03-reject-stale-concurrent-writes) | 02 | 11 |
| [04. Keep database lifecycle independent of liveness](issues/04-database-runtime.md#04-keep-database-lifecycle-independent-of-liveness) | 01, 02 | 12, 13, 14 |
| [05. Issue Tenant-scoped object access](issues/05-object-access.md#05-issue-tenant-scoped-object-access) | None | 15, 16, 17 |
| [06. Expire temporary copies and define storage accounting](issues/06-temporary-copy-expiry.md#06-expire-temporary-copies-and-define-storage-accounting) | 05 | 18, 19, 20 |
| [07. Specify write replay and outbox delivery](issues/07-write-replay-and-outbox.md#07-specify-write-replay-and-outbox-delivery) | 02 | 21, 22, 23 |
| [08. Specify recovery across Postgres and object storage](issues/08-object-consistency.md#08-specify-recovery-across-postgres-and-object-storage) | 05, 06 | 24, 25, 26 |
| [09. Record Phase 3 acceptance evidence](issues/09-phase-gate.md#09-record-phase-3-acceptance-evidence) | 03, 04, 06, 07, 08 | 27, 28 |

## Spec 19. Tenant data and storage contracts

**Depends on.** Spec 1.

**Covers.** Own Postgres schema and migration conventions, stable IDs, tenant policies, transactions, indexes, storage paths and lifecycle contracts. Feature specs define their domain invariants and this spec enforces common data boundaries. [Persistence decision](decisions.md#d-023--persistence-and-object-storage) · [Data principles](#data-model-principles)

**Related sources.** [Persistence and versioned writes](#persistence-replay-and-outbox-contracts) · [Storage lifecycle](#object-storage-lifecycle) · [Phase 3 approved decisions](#implementation-decisions) · [Tenant isolation checks · Q28–Q29](../../docs/archive/research/early-grilling.md#index-round-4-decisions) · [Originals and temporary copies · Q36](../../docs/archive/research/early-grilling.md#index-round-5-decisions)

**Done when.** An empty database migrates successfully. The application role cannot read or write another tenant's records. Concurrent writes and retries respect the relevant version, integrity and idempotency rules.

**Open or to verify.** Finish the entity and schema catalog, query plans, backup retention and object cleanup behavior after the last reference.

## Data model principles

Each artifact has one shared record for its identity, owner, originating chat, title and revision references. Each artifact type defines the canonical content of those revisions. Editors and the AI write to that model. Exporters read from it.

### Graded rules

- Save a new chat when the owner submits its first message. The owner can reopen that chat before it contains an artifact.
- Each artifact has one originating chat. A chat can contain multiple artifacts. The library reopens a saved artifact in its originating chat.
- Set the artifact's type when it is created and keep it fixed for its lifetime. An owner who wants to work in a different type creates a new artifact in that type. The new artifact has its own identity and revision history.
- Archive a chat with saved artifacts to hide it from recent history while keeping the library routes available. Permanent chat deletion is available after its artifacts have been deleted.
- A deck is a JSON index plus one restricted-HTML file per slide, with shared theme CSS.
- Each planned slide receives its page ID when the owner approves the outline. The ID is retained on retries of the same slide. [Artifact routes](../phase-8-public-website-and-onboarding/spec.md#artifact-routes)
- A duplicated deck opens in a new chat, copies the current saved editable content and gets a new artifact ID and new page IDs for all its slides. It starts private with its own revision history, share settings, comments and analytics.
- Types, themes, layouts, import handlers, exporters, roles and limits are configuration records, not literals in code.
- Configuration is versioned and validated on read.
- Comments and view events are separate records attached to an artifact. Slides comments use page IDs, so publishing a revision can preserve comments on retained slides. [Sharing and comments](../phase-13-exports-publishing-and-comments/spec.md#comments)
- Every write checks a version so a stale AI edit cannot overwrite a newer saved edit.
- Autosave creates versioned changes. Users can undo an AI revision or restore a saved version. Surface a version conflict when a stale change cannot be applied.

### Ungraded areas

The V1 entity schema and API payloads still need specification. Docs, Sheets and Markdown schemas belong to later release decisions. [Schema catalog plan](../../docs/archive/original-references/topic-index.md#11-database-storage-and-data-contracts) · [Internal API plan](../../docs/archive/original-references/topic-index.md#12-api-contracts-events-and-integrations)

Decisions: [D-009](../phase-4-api-foundation-and-runtime-configuration/decisions.md#d-009--everything-is-runtime-configuration), [D-017](../phase-11-slide-format-and-ai-workflow/decisions.md#d-017--slide-format-is-restricted-html-with-a-json-index).

## Persistence, replay and outbox contracts

Phase 3 defines the persistence rules below. [Spec 20](../phase-4-api-foundation-and-runtime-configuration/spec.md#spec-20-internal-api-events-and-provider-contracts) and Phase 4 implement request replay at the API boundary, and the first workflow that publishes events adds its outbox table and dispatcher. [Phase 3 spec](#phase-3-database-and-storage)

### Tenant context

- Every operation over tenant data runs inside `@acme/db` `withTenant` with a server-resolved `TenantId`.
- The transaction sets `app.tenant_id` for its lifetime and the database policy checks it. A missing or invalid context sees no rows and cannot insert.
- A specialized operation without a tenant (account provisioning, guest grant lookup, operator recovery) adds its own narrowly scoped entry point and permission check. Ordinary tenant access never bypasses the context.
- Pooled connections carry no tenant context after commit or rollback.

### Idempotent operations

A replay key is scoped to the operation and its trusted caller context. The persisted form is:

| Part | Rule |
|---|---|
| Scope | Operation name plus the trusted caller identity and Tenant. Provider event IDs use the scope their workflow defines. |
| Input | A canonical representation of the request input and the key. |
| Result | The committed result that the first successful request returned. |

- Repeating a key with identical input returns the committed result without repeating the business effect.
- Reusing a key with different input is rejected and never overwrites the stored result.
- Current authorization is checked before returning a stored result, so a caller who lost access receives today's denial.
- Concurrent duplicates produce one business effect. The database enforces uniqueness on the scoped key; the loser observes the committed result or the conflict.
- A write whose commit outcome is unknown is reconciled before any replay. It is never blindly retried.

Phase 3 owns these persistence guarantees. Phase 4 owns the request-level behavior and proof, the first provider workflow owns its event-ID scope, and Specs 5–6 and 10 own reconciling ambiguous writes and financial or job invariants.

### Outbox

- The business write and its outbox record commit in the same database transaction. A committed business change therefore has its event, and a rolled-back change has none.
- Delivery may repeat after a failure and may be out of order. Consumers deduplicate by event ID.
- The first workflow that publishes events adds its outbox table, records the event ID, payload, occurred-at time and delivery state, and runs the dispatcher. Phase 4 retains its replay proof and Phase 10 owns durable job recovery.

### Versioned writes

Every mutable record that can be edited concurrently carries a positive `version`. A write includes the expected version and the database updates only when it matches. Zero updated rows is a stale write; the caller receives a conflict and must reload. Content and version from the winning write remain consistent. [Data model](#data-model-principles)

## Object storage lifecycle

`@acme/storage` owns the object contract below. Live R2 behavior is verified in Phase 5; Phase 3 proves the contract with the approved provider fake. [Phase 3 spec](#phase-3-database-and-storage) · [Source retention](../phase-10-sources-themes-and-brand-kits/spec.md#source-retention)

### Object classes and keys

Keys are server-assigned, opaque and tenant-scoped: `TenantId/ObjectClass/opaque`. A replacement always receives a new key, so an old key never starts serving new bytes. Clients never choose keys.

| Class | Guest visibility | Lifecycle |
|---|---|---|
| `private-original` | Never | Private while a saved revision or reusable asset references it |
| `temporary-processing` | Never | Expires 24 hours after creation |
| `generated-media` | Only through a published snapshot | Private to the Tenant |
| `reusable-asset` | Only through a published snapshot | Private to the Tenant |
| `export` | Only when the grant includes download | Regenerated from an authorized revision |
| `published-snapshot` | Active Share grant | Reached only through the share route |

### Access

- Signed access is issued only after authorization. Owner access requires the matching Tenant and ownership; an expired entitlement may still read or delete but not edit.
- A guest read is allowed only for a `published-snapshot` (or an `export` when the grant includes download). Private originals are never guest-visible.
- Every new guest object request resolves the current Share grant from the database. A previously signed URL, cache entry or remembered grant does not bypass revocation. Phase 13 proves the live revocation path.
- Signed URL lifetimes are set by the first signing workflow. `@acme/storage` validates a positive lifetime up to 24 hours.

### Temporary copies

- Temporary processing copies expire exactly 24 hours after creation. An active processing attempt does not extend the deadline.
- A retry creates a fresh copy from an authorized original. If the original is unavailable, the workflow reports that the source is needed again instead of retrying an expired copy.
- Cleanup removes expired temporary copies and never removes a referenced private original.

### Visibility across Postgres and object storage

- An object becomes accessible only after its database reference commits. A file written before its record commits stays unreferenced and is eligible for cleanup.
- An abandoned upload stays inaccessible until the owning workflow records it. Phase 10 proves abandoned-upload recovery.
- Deletion ends logical access first and then retries physical object deletion. A storage failure therefore cannot restore access.
- An object referenced by any valid saved revision or reusable asset is preserved. The owning workflow enforces reference safety, and Phase 14 decides retention after the final reference disappears.
- A failed replacement publication preserves the previous published revision. Phase 13 proves this path.

### Accounting

- Each durable object counts once per Tenant across every reference.
- Uploads reserve capacity before acceptance and release it only after physical deletion.
- Temporary processing copies have a separate usage cap.
- Phase 3 defines the rules. Phase 10 enforces them with uploads, and Phase 15 validates measured use against the configured limits.
