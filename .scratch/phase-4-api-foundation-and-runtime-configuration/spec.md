# Phase 4 API foundation and runtime configuration

Status: complete (committed on stage; live Docker Postgres 18, Schemathesis 4.36.5, oasdiff v1.46.0, security:check, and full quality/E2E gates passed; no remote configured for PR promotion)

[Phase plan](../../docs/03-spec/spec-plan.md#phase-4-api-foundation-and-runtime-configuration) · [Approved decisions](../../docs/00-grilling-decision-log.md#33-phase-4-api-foundation-and-runtime-configuration) · [Public settings delivery ADR](../../docs/02-adr/0010-public-settings-without-postgres.md)

## Problem Statement

Operators need to update the public site and workspace without a rebuild, recover a failed delivery without repeating a write, and restore earlier settings without changing work already in progress. Public settings must remain available through a restart with Postgres stopped. Feature teams also need trusted request context, consistent errors, signed webhook replay, and reconnect behavior before adding accounts, billing, jobs, and comments.

## Solution

Extend the existing Fastify and shared contract interfaces with versioned settings and a protected local operator workflow. Use Postgres for authoritative writes and a durable, validated copy for public reads. Prove webhook, stream recovery, and generated HTTP behavior on the local stack. Carry the verified interfaces into the feature phases that own their deployed consumers.

## User Stories

1. As a developer, I want fresh local setup to initialize validated public settings, so that the local stack starts with known branding.
2. As a workspace user, I want bootstrap to recover after an API restart with Postgres stopped, so that I can still open the workspace.
3. As an operator, I want a typed failure when the public copy is missing or invalid, so that I can repair it without unintentionally restoring deployment settings.
4. As an operator, I want process liveness and public settings reads to leave Neon idle, so that routine traffic preserves the compute budget.
5. As an operator, I want to validate and review a complete candidate against the current version, so that I can see what will change before publishing.
6. As an operator, I want an invalid candidate or stale publish request to be rejected, so that it cannot replace valid newer settings.
7. As an operator, I want to publish a display name, so that the public site and workspace use it on the next page load without a rebuild.
8. As a maintainer, I want typed errors with request IDs and safe logs, so that I can correlate validation and authorization failures.
9. As a maintainer, I want the server to resolve identity, tenant, permissions, and the relevant settings version, so that protected commands can trust their context.
10. As a reviewer, I want history, publish, and rollback permissions to be checked separately, so that a read-only reviewer cannot change settings.
11. As an operator, I want identical concurrent or retried publication requests to return one committed result, so that they create one version and one audit entry.
12. As an operator, I want a reused key with changed input to return a conflict, so that a retry cannot silently become a different publication.
13. As a reviewer, I want authorization checked again before replay, so that a caller who lost access cannot recover an earlier result or repair delivery.
14. As an operator, I want to see when a publication has committed but public delivery is pending, so that I can retry safely while the previous copy remains visible.
15. As an operator, I want a same-key retry or explicit repair to finish delivery, so that a restart or lost response cannot create duplicate effects or overwrite a newer public copy.
16. As a site visitor, I want the published Authorship Light and Dark palettes, so that the site and workspace use the same settings without a rebuild.
17. As an operator, I want to update artifact labels and availability while preserving type keys, so that catalog edits preserve artifact identity.
18. As a workspace user, I want a clear empty state when all types are unavailable, so that I can distinguish an intentional empty catalog from a settings error.
19. As an operator, I want to roll back to validated retained values with an audit reason, so that I can restore settings and see the history of the change.
20. As a workflow maintainer, I want active and retried unfinished work to keep its original settings version, so that a publish or rollback cannot change its behavior midway.
21. As a workflow maintainer, I want new work to select the active version, so that a successful publish or rollback affects subsequent work.
22. As a provider integration maintainer, I want signed webhook fixtures verified over the original bytes before processing, so that invalid deliveries produce zero durable effects.
23. As a provider integration maintainer, I want a verified webhook replay to preserve the first result, so that a duplicate delivery produces one durable effect.
24. As a stream client, I want missed events and expired cursors to recover authoritative state and resume, so that a reconnect restores the expected view.
25. As a stream client, I want polling to read the same current state when streaming is unavailable, so that both transports converge.
26. As an API maintainer, I want generated HTTP tests and a reviewed OpenAPI baseline, so that the running contract can be checked and later changes compared.
27. As a release maintainer, I want evidence from one revision of the local stack, so that I can verify the Phase 4 gate and identify later-phase work.

## Implementation Decisions

### Request and authorization

- Extend the existing Fastify/oRPC/Zod boundary. Reuse correlated request IDs, typed public errors, safe structured logs and the generated contract. Resolve internal actor identity, tenant and permissions from trusted server context. Provide the active published settings version to operations that consume it. Public settings and process liveness work without a database query.
- Use an explicitly enabled local harness with a server-supplied actor to exercise protected configuration commands. Evaluate history, publish and rollback permissions separately through `@acme/authz`. Deny missing permissions, including on replay. Deploy operator HTTP access and `/admin/config` with verified staff identity in Phase 6.
- Use the existing Phase 3 tenant and replay contracts. Scope replay receipts to the operation and trusted caller context, including the tenant where applicable. Reusing the key for changed canonical input returns a conflict. Concurrent duplicates produce one business effect. Reconcile an unknown commit outcome before retrying a write.
- Keep the operator command interface responsible for the complete outcome of validation, authorization, version checks, replay, commit, and public delivery. Its caller provides trusted context, the candidate or rollback target, the reviewed active version, and the operation key. Keep transaction ordering and copy replacement inside the module. The public settings read interface exposes only the validated projection or a typed failure.

### Publish and roll back settings

- Support the product display name, stable artifact keys with editable labels and availability, and the Authorship Light/Dark palette. Validate complete candidates with `@acme/config`. Review the change against the current published settings version and require the operator to reload after a concurrent update. Keep draft editing within the editing session.
- Commit an immutable published settings version, the active version change, its audit record and replay receipt together in Postgres. Keep the settings schema version separate from the published settings version. Rollback publishes a new version from a retained version after validation against the current schema. Audit records identify the actor, previous version, resulting version and, for rollback, the source version and reason.
- Retain all versions, audit entries and publication replay receipts in Phase 4. Test that work started on a previous version, including a retry of unfinished work, can still read that version after publication and rollback. New work selects the current version. Phase 11 integrates this behavior with actual job retries and revisits retention.

### Deliver public settings

- Initialize the durable local public copy explicitly from validated deployment settings on fresh setup. Validate public settings on read. Missing or invalid public settings on a later startup produce a typed unavailable result independently of `/healthz`. Stop Postgres, restart Fastify and recover the last validated public copy without contacting Neon or Postgres.
- Update the durable public copy after the authoritative commit. Complete publication when the public copy contains that version or a newer one. If the update fails, preserve the previous validated copy and return a retryable public update pending result. Recheck authorization when the same key is retried, recover delivery without repeating the commit, and prevent an older retry from replacing a newer public copy. Use an explicit repair path and keep periodic polling off Postgres.
- Keep workspace bootstrap limited to the name and available artifact keys and labels. Deliver the palette separately. Both shells use the published name and palette on the next page load without a rebuild. Astro applies the values in the browser to its static pages. When no artifact type is available, show the workspace empty state. Saved artifacts and share links continue to follow their existing access policies.

### Webhooks, reconnect and API verification

- Verify webhook signatures over the original bytes on the dedicated test route before accepting a validated event. Use an approved signed fixture and prove a durable effect in real local Postgres. Invalid signatures and payloads leave no effect. A verified event replay leaves exactly one effect. The first provider workflow defines its event-ID scope and verifies its provider-specific contract.
- Prove missed-event and expired-cursor reconnect deterministically. Reconnect restores authoritative current state and resumes delivery. Polling reads that same state when streaming is unavailable. The jobs and comments workflows define their own event payloads and retention.
- Generate the internal OpenAPI artifact and HTTP routes from the shared contract. Run Schemathesis locally against the disposable stack and record the first reviewed OpenAPI baseline for later oasdiff comparisons. The first real event publisher owns its transactional outbox and dispatcher.

## Testing Decisions

Use the approved interfaces below. In each ticket, make one observable assertion fail first, implement enough to pass it, then repeat for the next behavior. Use explicit expected values, deterministic controls for time and cursors, the actual modules, and real local Postgres for durable effects. Inspect durable records alongside HTTP results where the requirement concerns atomicity or replay.

| Test seam | Coverage and prior art |
|---|---|
| Built browser and public Fastify HTTP | Phase 2 built-stack bootstrap, settings recovery, and Authorship theme tests establish the starting behavior. Extend them for reload, restart, and the empty catalog. Protected decisions are exercised separately. |
| Local authenticated Fastify command interface with real Postgres | Extend the existing Fastify error-contract tests and Phase 3 live Postgres acceptance approach. Verify permissions, optimistic version checks, audit, replay, partial delivery, rollback, and version pinning through commands and observable results. Clerk identity verification is outside this seam. |
| Actual HTTP for signed webhooks, SSE, and polling | Verify original bytes and durable webhook effects through Fastify. Use deterministic source state and cursor cases for stream recovery. Provider-specific behavior and actual job persistence are outside these proofs. |
| Generated HTTP on a disposable stack | Build on the Phase 2 OpenAPI artifact tests. Run Schemathesis against the generated routes and record the accepted baseline. Use the targeted cases above to prove authorization, concurrency, and stream behavior. |

### Phase gate

| Proof | Acceptance evidence |
|---|---|
| Built-stack HTTP and browser | Show the same published name and Light/Dark palette in both apps on a new page load without rebuilding. Verify the catalog label, hidden types and zero-type state. Assert malformed input returns the shared error with its request ID. |
| Local Postgres and authorization | Reject invalid settings, stale publication, absent staff permission and changed input under a reused key. Prove one version and one audit entry for concurrent duplicates, and deny replay after permission is lost. |
| Publication, interruption and rollback | Stop Postgres and restart Fastify to prove database-free bootstrap and liveness. Exercise missing or invalid public copies. Force a public copy update failure after commit, recover with the same key, and show that an older retry cannot overwrite a newer copy. Roll back to retained values and verify both new and previously pinned work resolve the expected versions. |
| Webhook and event recovery | Assert one durable effect for a valid replay and zero effects for invalid requests. Show reconnect and polling converge on the same current state. |
| Contract and quality | Record the local Schemathesis run, reviewed OpenAPI baseline and repository quality checks. Record the revision and environment with real-stack evidence. |

## Out of Scope

- Hosted public-copy storage and staging smoke belong to Phase 5. Verified Clerk/staff identity and the deployed operator interface belong to Phase 6. Saved drafts and approval queues are outside the Phase 4 workflow.
- Phase 7 owns the billing catalog and provider webhook. Phase 11 owns actual AI jobs, retry pinning in generation, and the retention review. Phase 13 owns guest comments. Each feature owns its payloads, event identity, adapters, and live checks. The first event publisher owns the transactional outbox and dispatcher.
- Static initial HTML keeps its build-time branding. Changes are applied in the browser on page load. Artifact creation, saved artifact access, and guest link permissions stay with their owning workflows.

## Further Notes

The repository spec plan assigns Phase 4 work from Specs 1, 18, 20, and 22. The [Phase 3 persistence contracts](../../docs/03-spec/persistence-contracts.md) and [Neon compute budget](../../docs/01-decisions/D-023-persistence-and-storage.md#neon-free-compute-budget) apply throughout. The following ticket map records the approved breakdown and direct blockers.

| Ticket | Spec-plan coverage | Stories | Blocked by |
|---|---|---|---|
| [01. Recover public settings after restart](issues/01-recover-public-settings-after-restart.md) | 1, 18 | 1–4 | None |
| [02. Publish a display-name change exactly once](issues/02-publish-display-name-exactly-once.md) | 1, 18, 20, 22 | 5–13 | 01 |
| [03. Recover a committed publication when delivery fails](issues/03-recover-publication-delivery.md) | 18, 20, 22 | 13–15 | 02 |
| [04. Publish and apply the Authorship palette](issues/04-publish-authorship-palette.md) | 1, 18 | 16 | 02 |
| [05. Publish artifact labels and availability](issues/05-publish-artifact-catalog.md) | 1, 18 | 17–18 | 02 |
| [06. Roll back settings and preserve pinned versions](issues/06-roll-back-and-preserve-pinned-versions.md) | 18, 20, 22 | 10, 19–21 | 03 |
| [07. Accept a signed webhook once](issues/07-accept-signed-webhook-once.md) | 20, 22 | 22–23 | None |
| [08. Recover event state through reconnect and polling](issues/08-recover-event-state.md) | 20 | 24–25 | None |
| [09. Exercise generated HTTP and establish the OpenAPI baseline](issues/09-verify-generated-http-contract.md) | 1, 20, 22 | 26 | 02 |
| [10. Record the Phase 4 gate](issues/10-record-phase-gate.md) | 1, 18, 20, 22 | 27 | 04–09 |
