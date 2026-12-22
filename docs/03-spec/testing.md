# Verification rules

The checks below are implementation and launch requirements. The [verified evidence](#verified-evidence) section records completed checks.

A behavior is complete only when it works in the real stack, has a test that fails without the change, and passes `pnpm check`, `pnpm knip`, `pnpm dup` and `pnpm deps:check` with no new warnings.

Tests assert specific values and side effects, not merely that something exists. They do not depend on order, wall-clock time, random values or the network. The data layer is tested against real Postgres. Third-party boundaries are mocked with the approved fakes; modules from this repository are not mocked.

## Phase 2 verification

Run the built workspace and Fastify with Postgres absent. Verify liveness, typed bootstrap, safe error recovery, request correlation and the generated internal OpenAPI. Use a local HTTP server for outbound transport tests and public module interfaces for Artifact and authorization contracts ahead of their product workflows. Use Storybook for shared control behavior and the real app shells for Authorship integration. [Phase 2 testing decisions](../../.scratch/phase-2-shared-packages/spec.md#testing-decisions)

## Test environments and provider boundaries

Run compatible data-layer checks on pull requests with PGlite. Run a container using the production Postgres version on nightly runs and pull requests that need compatibility checks. Keep routine CI and local database checks off hosted Neon compute. Run Neon-specific checks in isolated staging with test data. [Neon compute budget](../01-decisions/D-023-persistence-and-storage.md#neon-free-compute-budget)

Routine CI uses approved fakes at third-party boundaries. When a critical integration changes, verify its fake against a provider sandbox where one is available. When a provider sandbox is unavailable, verify the fake against the documented contract and record authenticated behavior that still needs live verification. Render is the available hosted environment. Live checks use approved development credentials and test data.

## Access and billing checks

- Exercise the access rules at the API and database boundaries. Verify accounts cannot access each other's decks, uploads, exports, billing or credits. Verify valid view and comment grants, denied actions under view-only grants, and denial after revocation. Verify Postgres row-level security using the application role.
- Use fast-check and real Postgres to cover duplicate and out-of-order provider events and concurrent credit settlement. Assert the resulting entitlement, credit balance, reservation state and ledger entries.
- Complete an approved action with a saved result and a missing usage report. Verify settlement charges the approved estimate exactly once and closes the reservation automatically. Deliver a late usage report and verify the customer charge stays the same.
- Verify all tiers expose the same editing, template, brand kit, export and sharing features and enforce their configured allowances. Verify each annual price is below twelve monthly payments for the same tier and that annual subscriptions issue credits monthly.
- Publish a price, currency and allowance change mid-term. Verify the existing subscription retains its purchased terms, new purchases use the updated terms, and changes are disclosed before the existing subscription renews.
- Confirm a full payment reversal after some purchased credits have been spent. Assert that unused credits from that purchase are removed once through an audited entry, settled charges are preserved, valid purchases still grant access, and spent credits do not become customer debt.
- Buy a credit pack and advance across subscription renewal with a test clock. Verify its cutoff is based on its purchase date, stays fixed through renewal and appears before purchase and in the wallet.
- Run A2UI clarification, source research and outline review and verify the wallet remains unchanged. For generation, AI slide insertion, AI revisions and Ask Deck, verify the estimate is shown, the action waits for approval and the ledger records the reservation, confirmed charge and unused credits released.
- Run repo-wide Stryker and diff branch coverage locally, then attach the results to the pull request. [Quality gates](../01-decisions/D-032-quality-gates.md#consequences)

## Public launch rehearsal

Use reviewable acceptance tests tied to the requirements. A separate hidden acceptance suite is deferred.

Use approved payment fixtures in development. Before opening public signup, run the customer workflow in staging. Sign up, complete a provider-approved test payment and verify the resulting entitlement and credits. Create and export a deck, then use its share link to view the deck and leave a comment as a guest. Rehearse reverting to the previous app release and restoring the staging database from a backup.

The first implementation milestone exercises the full paid path with A2UI intake, live generation, editing, sharing and every approved Slides export. Verify phone, tablet and desktop editing in addition to the guest viewer.

Run five guided first-deck sessions with representative users and real, non-sensitive presentation briefs. Ask each person to make a substantive edit and export or share a deck they would send. Record where participants get stuck, which steps require help, and what participants redo. Review the observed outcomes at launch review.

The approved rehearsal is recorded in [decision log §21](../00-grilling-decision-log.md#21-saas-launch-checklist-questions) and [index round 5](../00-grilling-decision-log.md#index-round-5-decisions).

### Launch browsers

Verify the full editing workflow, including publishing and downloads, on iPhone Safari, Android Chrome, and current desktop Chrome, Edge, Firefox and Safari. Advertise support after these checks pass.

### Recovery rehearsal

- Rehearse recovery of deployment access before relying on staging. Verify the recovery email can be reached independently of the Slides domain and test an MFA backup method. Keep the private account inventory outside the public repository.
- Restore a staging backup from before a verified payment, an outstanding credit hold, a share revocation and a deck deletion. Keep checkout and AI paused until payments and holds reconcile. Before reopening guest access, verify the revoked link and deleted deck remain inaccessible. Check that reconciliation preserves valid purchases and creates no duplicate grants or charges.

## Slides creation and editing checks

- Give the AI a brief with a missing detail and verify its A2UI question addresses that detail. Submit an answer and verify it appears in the final outline.
- Use a non-sensitive test fixture containing simulated private names and figures. Verify normal research omits those details, and a query that requires them reaches the search provider only after the owner approves the exact query.
- Give the AI a brief with multiple sources and public research. Verify that source processing, research and outlining stream progress before the first slide preview, and that writing and layout-check events reflect actual work after outline approval. Observe completed slides replacing pending skeletons. Reconnect and verify the current activity, job state and saved slides are restored.
- Select text and then an image. Verify the available tools change with selection type and Ask AI changes only the requested content. Apply one explicit change to several slides and undo it as a single revision.
- Use Ask AI to insert one slide at a chosen position. Verify it uses the deck's sources and visual style, adjacent slides keep their IDs and content, and one undo removes the insertion.
- Drag and resize an element and verify its visible position and size during the gesture. Release it, reload the deck, and verify the saved position and dimensions. Undo treats each completed gesture as one edit.
- Export a deck that uses a whole-slide image. Verify the result identifies that slide and that the other slides retain their supported editable content.
- Stop generation during a multi-slide deck and retry the unfinished slides. Verify the completed slides and settled credits remain consistent.
- Exercise both an AI provider outage and a reached spend limit. Verify new affected actions stop before any credit reservation, in-flight work follows the settlement rules, and editing, downloads and sharing still work for authorized users when their dependencies are healthy.
- Verify failed generation releases the full reservation if it incurred no provider costs and charges confirmed billable usage once. For a failed job with known provider cost and a missing usage amount, verify it charges the approved estimate once.
- Expire an owner's paid access. Verify they can view and delete existing decks and revoke guest access. Verify editing, owner downloads, exports, publishing updates and AI actions require an active entitlement. Verify the published link remains usable by a guest until revocation.
- Verify scripts catch clipping, missing assets and unintended overlaps. Test the initial deck languages across editing and exports before offering them.
- After the first subscription payment is confirmed, verify checkout opens creation with first-run guidance. Verify pending and unsuccessful payments stay on checkout return.
- Create two artifacts in the same chat. Open each from the library and verify it returns to that chat. Approve a deck outline, open a pending slide and verify its page ID stays stable after generation and a retry.
- Select a template and brand kit with conflicting locks. Verify the A2UI prompt shows the conflict before generation charges begin and starts writing only after the owner resolves it and approves generation.
- Publish a deck and verify the guest viewer shows every slide from the saved revision. With Live updates off, save an edit and verify it stays private until the owner publishes. With Live updates on, verify a successful save publishes the new revision after a short delay. Keep a guest viewer open and verify it refreshes without a reload in both modes. Turn Live updates off and verify subsequent saves stay private until publication.
- Report a shared artifact as a guest. Verify support receives the report and an authorized staff member's action disables guest access and records an audit entry. Verify the owner cannot restore staff-disabled access and authorized staff can.
- Open creation and leave before sending a message. Verify no chat appears. Submit a first brief and verify the chat can be reopened before generation. Archive a chat containing a deck, reopen the deck from the library and verify permanent chat deletion requires deleting its artifacts first.
- Duplicate a deck. Verify the duplicate opens in a new chat with the same saved editable content, new artifact and page IDs, and private sharing. Verify its revision history, comments and analytics are independent of the source.
- Remove a linked slide and publish the update. Verify the old URL opens the first available slide and shows an explanation. Verify comments on kept slides stay visible to permitted guests and comments on the removed slide appear in owner-only history.
- Disable a share link and verify guest access ends. Re-enable it and verify the existing URL works again. Check that the guest viewer and enabled guest downloads contain all published slides and their written citations while speaker notes, chat history, original uploads and structured citation details remain private.
- Use a comment link while signed out. Verify a guest can submit a comment after providing a display name. Verify the same action is denied under a view-only grant.
- Publish configuration changes midway through a job. Verify the job and a retry of its unfinished slides use the recorded version. Verify the next job uses the newly published version, including after a rollback.
- Advance the test clock across the 24-hour cleanup threshold. Verify temporary processing copies are deleted and private originals referenced by saved decks remain available to their owners.

## Verified evidence

### Phase 1 tooling

- On Windows with Node.js 26.15.0 and pnpm 12.29.0, the frozen install, `pnpm quality`, `pnpm knip`, and all 20 local Vitest tests passed. The V8 coverage run and the repository-wide Stryker dry run passed.
- Running the Git pre-push hook with simulated ref updates rejected `stage:main` and accepted `stage:stage`. A focused Stryker run for the push guard scored 94.12%. The full mutation execution was stopped after its initial test run.
- The diff report tests use a temporary Git repository and cover a threshold failure and a dirty working tree. The closing Phase 1 pull request still needs full mutation and branch coverage results against its actual base, plus the three-app smoke test and Linux and hosted checks. [Phase 1 gate](spec-plan.md#phase-1-monorepo-and-quality-baseline)

### Phase 3 database and storage

- On Windows with Node.js `v26.15.1`, pnpm `12.29.0`, and Docker `29.10.1` running `postgres:18` (`slides-postgres-18`) on base revision `b9504fb`, `APP_PROFILE=local pnpm db:verify:pg` passed `4/4` tests:
  - Fresh migration install (`0001_app_schema.sql`, `0002_tenant_fixture.sql`, `0003_tenant_fixture_index.concurrent.sql`), rerun idempotency with row survival, concurrent index creation outside a transaction block, and database-generated UUIDv7 parsed by `@acme/ids`.
  - Limited application role (`slides_app`, `rolbypassrls = false`) read/write isolation, cross-tenant `INSERT`/`UPDATE`/`DELETE` denial, cross-tenant FK rejection, `app.schema_migrations` denial, and DDL/RLS-disable denial.
  - Missing-context `SELECT`/`INSERT`/`UPDATE`/`DELETE` denial and zero `app.tenant_id` carryover on reused pooled connections after both `COMMIT` and `ROLLBACK`.
  - Barrier-coordinated concurrent versioned updates asserting one winner matching the persisted row content (`version = 2`) and one `StaleWriteFailure`.
- `pnpm db:squawk` passed (`0` issues in 3 SQL migration files), `pnpm typecheck` passed (`0` errors with `skipLibCheck: false` and `exactOptionalPropertyTypes: true` via `.d.ts` patches for `@electric-sql/pglite@0.6.4` and `drizzle-orm@0.45.4`), `pnpm format:check`, `pnpm lint`, `pnpm deps:check`, `pnpm quality`, `pnpm dup`, `pnpm knip`, and `gitleaks` all passed (`0` errors/warnings/clones/leaks), and all Phase 3/API/fake Vitest tests passed.
- Deferred follow-on evidence stays assigned to Phase 4 (request replay/idempotency), Phase 5 (isolated Neon and live R2 staging smoke), Phase 10 (abandoned-upload recovery, temporary cleanup, upload quota enforcement), Phase 13 (failed publication and live guest revocation), and Phases 14–15 (retention, backup/restore rehearsal, capacity budgets). [Phase 3 spec](../../.scratch/phase-3-database-and-storage/spec.md)

### Earlier verification

- SHA-256 deduplication: fourteen duplicate files removed, no duplicate hash groups remaining.
- Converter call: HTML file with `to=pdf` returned HTTP 200 with `%PDF-1.4`, fonts and `/ToUnicode`; `to=md` returned HTTP 200.

Evidence: [D-014](../01-decisions/D-014-dedupe.md), [D-016](../01-decisions/D-016-converter-contract.md), `AGENTS.md`.
