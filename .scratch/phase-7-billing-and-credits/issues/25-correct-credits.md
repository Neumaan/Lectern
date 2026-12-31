# 25. Correct an account's credits by command

Status: done

**What to build** — The project owner can fix a credit mistake with a permanent record of who and why.

**Blocked by** — [06 Renew plans and grant credits every month](06-renew-and-grant-monthly.md)

[Phase 7 · Owner commands](../spec.md#owner-commands) · [Decisions](../decisions.md#screens-email-and-operations) Q20

- [x] The command takes an account, a positive or negative amount, a reason, and an expiry for added credits. It runs only with the owner's direct database credentials.
- [x] It adds a ledger entry with the operator, time and reason. Repeating the same key changes nothing.
- [x] Removing more than the unused credits is refused with the available amount.

## Comments

- 2026-12-30. Built on local branch `phase7/correct-credits-cli` and merged into `integration/phase7-billing`. Added `tooling/db/credits-cli.ts` and `tooling/db/credits-cli.test.ts` mirroring `staff-cli.ts` and delegating to `@acme/billing`'s `correctCredits` using `migrationUrl`. Verified with 2/2 passing Vitest tests (`credits-cli.test.ts`), `oxlint`, policy checks, `deps:check` (983 modules, 0 violations), and `tsc -b`.
- 2026-12-31. Review fixes on `fix/phase7-review-findings`: rejected `expiresAt <= now` for positive corrections and extra `expiresAt` for negative corrections before opening the database; restored `process.exitCode` via `onTestFinished`.
