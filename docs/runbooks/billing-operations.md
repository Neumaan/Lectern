# Billing Operations Runbook

Short operational procedures for running billing day to day, recovering from incidents, and reconciling payouts.

No secret values, credentials, provider identifiers, or personal names appear in this document.

**Related docs:** [Dodo setup runbook](dodo-setup.md) · [Access review](../access-review.md) · [Phase 7 spec](../../.scratch/phase-7-billing-and-credits/spec.md)

## 1. Changing a Price

1. **Create a new Dodo product** in USD with the matching interval and tax setting (`taxIncluded: false` unless intentionally tax-inclusive). Leave the old product active until no live subscription references it.
2. **Publish the updated catalog** via `/admin/config` (requires `config:publish` and a recent second factor). Publishing checks each changed price against Dodo (price, currency, interval, tax setting, and recurring type) and refuses mismatches. Do not remove an active plan or pack key; hide unused items instead.
3. **Automatic schedule and notice:** Immediately after publication and during the daily billing run (`03:00` UTC default), Lectern compares each subscriber's next renewal against the published catalog.
   - When the price changes, Lectern schedules the new Dodo product for the subscription's next billing date.
   - When only monthly credits change, nothing changes in Dodo.
   - Both queue one `termsChanging` email per subscriber, renewal date, and new terms. Ending subscriptions are skipped; grace subscriptions retry after payment recovers.
4. **Rollback:** If a price was published in error, roll back the settings version in `/admin/config` (requires `config:rollback` and a recent second factor). The same comparison removes or replaces the scheduled change in Dodo.

## 2. Issuing a Refund

1. **Check policy:** Unused credits are never refunded. Issue a refund only when required by law or to correct a Lectern billing mistake. Dodo allows refunds for **30 days** after payment by default.
2. **Issue in Dodo dashboard:** Set the refund amount explicitly (partial or full).
3. **Verify the effect:**
   - **Full refund:** On webhook sync (or the daily run), Lectern performs a full reversal — removing unused credits from that purchase, ending paid access granted by that payment (while preserving any earlier still-valid term), and stopping the renewal in Dodo. Spent credits never become a debt.
   - **Partial refund:** Changes nothing automatically and surfaces in the billing report so the owner decides whether to adjust credits.
4. **Manual credit adjustment (when needed):** Run `tooling/db/credits-cli.ts` with the owner's direct database credentials (`MIGRATION_DATABASE_URL`):

   ```bash
   node tooling/db/credits-cli.ts <tenantId> <credits> <key> <operator> "<reason>" [expiresAtIso]
   ```

   - Use a negative integer for deductions (omit `expiresAtIso`) or a positive integer for grants (provide a future ISO-8601 `expiresAtIso` with offset).
   - Provide a unique idempotency `<key>`. Repeating the command with the same key makes no second change (`Correction already applied.`).
   - Record a concise, factual `<reason>` (no PII).

## 3. Answering a Dispute

1. **Open dispute:** When Dodo sends an open or challenged dispute, Lectern automatically freezes the disputed purchase's unused credits while keeping access active.
2. **Submit evidence in Dodo dashboard:** Respond before Dodo's deadline using payment/order references, credit usage history, and proof that the no-refund policy and price terms were shown before checkout. Never attach secrets or unrelated account data.
3. **Outcomes (handled automatically on sync):**
   - **Won:** Unused credits from that purchase are unfrozen.
   - **Lost, accepted, or closed without a reply:** Treated as a full reversal — unused credits removed, access from that payment ended (earlier still-valid term kept), and renewal stopped in Dodo.
   - **Automatic Visa refund:** Dodo reports it as a lost dispute, and Lectern treats it identically as a full reversal.

## 4. Reading the Billing Report

The daily billing run (`03:00` UTC default) sends **one finding count** to Sentry when new findings exist. A run with zero new findings sends nothing.

Run the report CLI with the owner's direct database credentials (`MIGRATION_DATABASE_URL` — never `slides_app` or a `-pooler` host) and `OPERATIONS_TENANT_ID`:

```bash
node tooling/db/billing-report-cli.ts list
```

The command outputs PII-free JSON lines covering:

- **`mismatch`:** Open findings in `app.billing_mismatches` (for example, second paid subscriptions, partial refunds, unknown signed events, or product mismatches).
- **`failed_email`:** Rows in `app.email_messages` stuck in `failed` status.
- **`excess_usage`:** Holds in `app.credit_holds` where actual provider usage exceeded the approved hold (`excess > 0`).

To close a handled mismatch with an audited reason:

```bash
node tooling/db/billing-report-cli.ts resolve <caseId> "<reason>"
```

Mismatches also auto-resolve via `app.reconcile_billing_mismatch` (`resolved_reason = 'reconciled'`, `resolved_by = 'system'`) once Dodo and Lectern agree.

## 5. Reconciling After a Database Restore

1. **Pause new sales if needed:** If the restored snapshot lags significantly behind live time, set `newSalesAllowed: false` in `/admin/config` while reconciling.
2. **Inspect Dodo dashboard:** Check subscriptions, payments, refunds, and disputes created or modified since the snapshot timestamp.
3. **Run the daily billing pass:** When the API starts after a missed run, it automatically executes a catch-up pass (`shouldRunCatchUp`). That pass syncs due subscriptions, open orders from the last 3 days, refunds and disputes since the last run (with 1 day of overlap), retries disabled-account stops and price changes, releases overdue holds, queues reminders, and delivers waiting emails.
4. **Check and clear open findings:** Run `node tooling/db/billing-report-cli.ts list`.
   - Cancel and refund any duplicate paid checkout in Dodo.
   - Apply any missing credit adjustments with `tooling/db/credits-cli.ts` using a unique idempotency `<key>` and written `<reason>`.
   - Resolve each reviewed mismatch via `node tooling/db/billing-report-cli.ts resolve <caseId> "<reason>"`.
5. **Re-enable sales** (`newSalesAllowed: true`) once Dodo and Lectern agree.

## 6. Monthly Payout Check

1. Export Dodo's monthly payout statement covering the target UTC calendar month (gross payments, refunds, disputes, automatic Visa refunds, fees, tax, and net payout).
2. Compare payment totals against Lectern's `app.payments` table for the same period (amount in whole USD cents, status, refund state, and dispute state).
3. Account for normal settlement lag between payment capture date and payout date.
4. Confirm every full refund, lost dispute, and automatic Visa refund has a matching reversal entry in `app.credit_entries`.
5. Investigate any variance and verify no unresolved cases remain in `node tooling/db/billing-report-cli.ts list`.

## Protected-File Change Request for Human Reviewer: `.dependency-cruiser.cjs`

> [!NOTE]
> `.dependency-cruiser.cjs` is a protected file under repository policy and **was NOT edited** by the agent. A human reviewer should apply this one-line update.

`packages/email` holds server-only transactional email delivery (Brevo HTTP adapter, message templates, and queue persistence) and should share the same `browser-to-node` boundary already enforced for `packages/billing`.

**Current line (`.dependency-cruiser.cjs:8`):**

```js
const nodeOnly = "^packages/(?:logger|db|auth|billing)(?:/|$)|(?:^|/)node_modules/(?:pg|pino|dodopayments)(?:/|$)";
```

**Requested change:**

```js
const nodeOnly = "^packages/(?:logger|db|auth|billing|email)(?:/|$)|(?:^|/)node_modules/(?:pg|pino|dodopayments)(?:/|$)";
```
