# 07. Specify write replay and outbox delivery

Status: done

**What to build**

Document the persistence contract for idempotent operations and atomic outbox writes.

**Blocked by**

[02. Prove Tenant isolation and database-issued IDs](02-tenant-boundary.md#02-prove-tenant-isolation-and-database-issued-ids)

**Spec coverage**

[Phase 3 stories 21, 22, 23](../spec.md#user-stories)

## Acceptance criteria

- [x] Define the operation and caller scope for replay keys, replay of the committed result for identical input, rejection of changed input, and one business effect under concurrent duplicates. Recheck current authorization before returning a stored result.
- [x] Define atomic commit of the business write and outbox event, repeat delivery after failure, and consumer deduplication by event ID.
- [x] Assign Phase 4 the request-level replay proof and the first publishing workflow its outbox table and dispatcher. Record the owning workflows for provider event IDs and ambiguous writes.

## Comments

Recorded in `.scratch/phase-3-database-and-storage/spec.md#persistence-replay-and-outbox-contracts`, including explicit ownership for Phase 4 (request replay), provider workflows (event-ID scope), and Specs 5–6 and 10 (ambiguous-write reconciliation and financial/job invariants).
