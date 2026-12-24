# 10. Verify a pull request without hosted secrets

Status: ready-for-agent

**What to build** — A reviewer sees reproducible required results on an ordinary PR and a rejected invalid promotion.

**Blocked by** — None (can start immediately)

[Phase 5 · Checks and promotion](../spec.md#checks-and-promotion) · [Decisions](../decisions.md)

- [ ] Obtain human review for protected workflow changes. Run the PR matrix from the spec on Linux, including a built browser smoke and compatible data tests. Add Workers coverage as bindings land.
- [ ] Demonstrate that a failing required check blocks the release decision and that promotion accepts only the same repository’s stage branch. Document the GitHub Free enforcement limitation.
- [ ] Prove the job uses no live provider credentials or hosted Neon and reports the exact revision. Keep full local mutation and diff coverage evidence in the promotion procedure.

## Comments
