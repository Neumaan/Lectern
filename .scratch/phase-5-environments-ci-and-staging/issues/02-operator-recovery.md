# 02. Rehearse provider recovery

Status: ready-for-human

**What to build** — The owner can recover staging control after losing the primary MFA device.

**Blocked by** — None (can start immediately)

[Phase 5 · Environment and operator access](../spec.md#environment-and-operator-access) · [Decisions](../decisions.md)

- [ ] Confirm the independent recovery mailbox, private account inventory and offline backup codes without copying them into the tracker.
- [ ] From a clean browser, verify backup MFA for GitHub, Cloudflare, Render, Neon and Infisical. Record only date and outcome.
- [x] Treat missing recovery access as a blocker for provisioning. Confirm spending requests go to the owner.

## Comments

The [operator recovery procedure](../../../docs/testing.md#phase-5-operator-access) is ready. The live rehearsal requires the project owner. [Staging provisioning](12-staging-providers.md) remains blocked until this ticket records a passing date and result.

On 2026-12-26, the project owner said that access to every provider account works, and asked for the later tickets to proceed without the recorded rehearsal. No rehearsal using a clean browser and backup MFA was recorded, so boxes 1 and 2 stay unticked, and the owner accepts the lockout risk. This owner decision lifts the block on [ticket 12](12-staging-providers.md).
