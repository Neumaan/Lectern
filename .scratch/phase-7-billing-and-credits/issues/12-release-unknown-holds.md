# 12. Release holds whose cost stays unknown

Status: done

**What to build** — A failed action with unknown cost never locks an owner's credits for longer than the deadline.

**Blocked by** — [11 Settle completed, failed and cancelled actions](11-settle-holds.md)

[Phase 7 · Estimates, holds and settlement](../spec.md#estimates-holds-and-settlement) · [Decisions](../decisions.md#credits) Q14

- [x] An unknown outcome keeps the hold open until the configured deadline, then releases it in full on the next wallet read.
- [x] An action that never reports an outcome is treated the same way, with the deadline counted from its last started step or from the hold.
- [x] Usage that arrives before the deadline settles normally. Usage that arrives after it changes no customer charge.
- [x] The credits page explains that the amount is being checked and until when.

## Comments

- 2026-12-30. The first three boxes are proven on `phase7/credit-ledger` in `packages/billing/tests/lib/holds.test.ts`. The deadline of a reported unknown cost runs from that first report. The credits page box stays open for ticket 09, which builds the page. `readWallet` already returns `checking`, the amounts being checked and until when.
- 2026-12-31. Completed the credits page box on `phase7/release-unknown-holds-ui`: confirmed `billingCreditsCheckingMessage` uses glossary-aligned copy (`{credits} credits are reserved while provider cost is checked until {date}.`, avoiding `hold`), fixed duplicate React keys in `CreditsSummary` when two checking reservations share amount and deadline (`${item.until}-${item.credits}-${index}`, matching `BatchRows`), tightened `apps/web/src/billing-credits-page.test.tsx` to assert the exact formatted deadline and zero `console.error` duplicate-key warnings, and added deterministic `checking` coverage in `packages/billing/tests/lib/customer-credits.test.ts` (using `hoursLater(rules.unknownCostHoldHours)`). Results: `oxfmt`, `oxlint` (0 warnings/0 errors), `ast-grep`, `complexity`, `test policy`, `tickets`, `UI routes`, and `pnpm typecheck` passed; Vitest passed (`holds.test.ts` 6/6, `customer-credits.test.ts` 3/3, `billing-credits-page.test.tsx` 7/7). Note: `readWallet` only surfaces `status === "unknown"` in `checking` (in-flight `open` actions still release at the deadline). Pre-existing failures on `integration/phase7-billing` (untouched here, outside this diff): `apps/web/src/billing-credits-sections.test.tsx` (`__API_ORIGIN__` undefined via `billing-subscription.tsx` → `workspace-client.ts`), `pnpm knip` (4 unused exports, 2 unused types), `pnpm dup` (22 clones, 0.21%), and `pnpm deps:check` (`cancellation.test.ts` → `lib/cancellation.ts`).
