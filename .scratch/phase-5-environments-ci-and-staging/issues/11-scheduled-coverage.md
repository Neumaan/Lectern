# 11. Select compatibility and nightly tests

Status: ready-for-agent

**What to build** — A maintainer can run compatibility checks on risky changes, recover a missed nightly and trigger either suite manually.

**Blocked by** — [10 Verify a pull request without hosted secrets](10-pr-checks.md)

[Phase 5 · Checks and promotion](../spec.md#checks-and-promotion) · [Decisions](../decisions.md)

- [ ] Obtain human workflow review. Demonstrate selection for every database-sensitive class, API-only changes, combined changes and unrelated changes. Verify generated OpenAPI against the reviewed baseline.
- [ ] Run real Postgres 18 isolation and Schemathesis against a disposable stack. Run both with full browser, Lighthouse and accessibility checks nightly at 02:00 Asia/Kolkata.
- [ ] Use controlled history and time to prove only successful unchanged nightlies skip. Failed, cancelled and incomplete runs retry. Manual requests override skipping.

## Comments
