# Persistence, replay and outbox contracts

Phase 3 defines the persistence rules below. [Spec 20](spec-plan.md#spec-20-internal-api-events-and-provider-contracts) and Phase 4 implement request replay at the API boundary, and the first workflow that publishes events adds its outbox table and dispatcher. [Phase 3 spec](../../.scratch/phase-3-database-and-storage/spec.md)

## Tenant context

- Every operation over tenant data runs inside `@acme/db` `withTenant` with a server-resolved `TenantId`.
- The transaction sets `app.tenant_id` for its lifetime and the database policy checks it. A missing or invalid context sees no rows and cannot insert.
- A specialized operation without a tenant (account provisioning, guest grant lookup, operator recovery) adds its own narrowly scoped entry point and permission check. Ordinary tenant access never bypasses the context.
- Pooled connections carry no tenant context after commit or rollback.

## Idempotent operations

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

## Outbox

- The business write and its outbox record commit in the same database transaction. A committed business change therefore has its event, and a rolled-back change has none.
- Delivery may repeat after a failure and may be out of order. Consumers deduplicate by event ID.
- The first workflow that publishes events adds its outbox table, records the event ID, payload, occurred-at time and delivery state, and runs the dispatcher. Phase 4 retains its replay proof and Phase 10 owns durable job recovery.

## Versioned writes

Every mutable record that can be edited concurrently carries a positive `version`. A write includes the expected version and the database updates only when it matches. Zero updated rows is a stale write; the caller receives a conflict and must reload. Content and version from the winning write remain consistent. [Data model](data-model.md)
