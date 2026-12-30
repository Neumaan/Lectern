# 05: Preserve Artifact identity across revisions

Status: done

**What to build:** Keep an Artifact's identity and type stable while tracking saved and Published revisions independently.

**Blocked by:** [01. Restore the quality baseline](01-restore-quality-baseline.md#01-restore-the-quality-baseline)

## Acceptance criteria

- [x] Start with a failing test through the public Artifact contract. Assert that a save preserves the Artifact ID, owner and fixed type, selects the new saved revision, and leaves the Published revision in place under manual publishing.
- [x] Use fixed UUIDv7 fixtures to verify valid parsing and rejection of malformed IDs and other UUID versions.
- [x] Verify that UserId, TenantId, OrgId and ArtifactId cannot be interchanged at compile time.

[Phase 2 spec](../spec.md#phase-2-shared-packages)

## Comments

- 2026-12-30: Audited against `stage` at `ace3657`. Evidence: `packages/artifacts/tests/index.test.ts` and `packages/ids/tests/index.test.ts`.
