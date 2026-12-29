# 18. Run billing checks once a day

Status: ready-for-agent

**What to build** — Missed Dodo events repair themselves within a day.

**Blocked by** — [12 Release holds whose cost stays unknown](12-release-unknown-holds.md), [17 Send an email when paid access ends](17-send-first-notice.md), [32 Return from checkout to a clear result](32-checkout-return.md)

[Phase 7 · Daily billing run](../spec.md#daily-billing-run) · [Decisions](../decisions.md#screens-email-and-operations) Q31

- [ ] The run starts at the configured time inside the API, runs once per date across restarts and instances, and catches up after downtime.
- [ ] It syncs due subscriptions, open orders from the last three days, and the payments behind Dodo's refunds and disputes since the last run. Tests lose the event of a first payment, a refund and a dispute, and the run repairs each.
- [ ] It cancels ended subscriptions that Dodo still has open, releases overdue holds, delivers waiting email and stores mismatches, in small batches with one tenant context each.
- [ ] The due-account function returns tenant IDs only, and the application role can call only that function.
- [ ] One failing account does not stop the others. A test shows no database query between runs.

## Comments
