# Dodo Payments Setup Runbook

This runbook lists every dashboard setting and integration step required to configure Dodo Payments for Lectern (test mode for staging; live mode only after merchant approval is recorded).

No secret values, credentials, provider identifiers, or personal names appear in this document.

**Related docs:** [Billing operations runbook](billing-operations.md) · [Access review](../access-review.md) · [Phase 7 spec](../../.scratch/phase-7-billing-and-credits/spec.md#catalog-and-settings) · [Phase 7 decisions](../../.scratch/phase-7-billing-and-credits/decisions.md#36-phase-7-billing-credits-and-transactional-email)

## 1. Create Products

Create every product in **USD** with **tax excluded** (`taxIncluded: false` in the default catalog).

- **Plans (recurring):** Create **one monthly** product and **one annual** product for each plan (starting catalog: Starter, Plus, Pro). Confirm the annual price is strictly less than twelve monthly payments.
- **Credit packs (one-time):** Create **one one-time** product for each credit pack (starting catalog: 100, 500, and 1,500 credits).
- **Minimum prices:** Plans must be at least $1.00 and packs at least $0.50.
- Enter each product ID into the runtime catalog published through `/admin/config`. Publishing validates price, currency, interval, tax setting, and recurring type against Dodo and refuses mismatches.

> [!IMPORTANT]
> **Why an old product stays until no subscriber uses it:** Every price change requires a **new** Dodo product. Do not delete or archive an old product while any active, ending, or grace subscription still references it. Existing subscribers stay on their agreed product until their next renewal, and rollbacks or sync lookups may still reference the earlier product. Keep an old product untouched until zero live subscriptions use it.

## 2. Grace Period and End-of-Grace Action

- Set Dodo's **grace period** to **7 days**, matching the default `graceDays: 7` runtime setting in `packages/config/defaults/plans.json`.
- Set the action at the end of grace to **cancel** the subscription.
- If the owner later updates `graceDays` in `/admin/config`, update Dodo's grace setting to match. Lectern's `graceDays` setting is always the source of truth for **Paid access**.

## 3. Payment Retry Settings

- Configure Dodo's failed-payment retries to stay inside the 7-day grace window where the dashboard allows.
- **Why Lectern cancels in Dodo when grace ends:** Dodo can retry a failed card for up to **13 days** by default, which is longer than Lectern's grace period. When grace ends, Lectern explicitly cancels the subscription in Dodo so a customer cannot be charged after losing paid access or pay twice after resubscribing. A new plan checkout waits until that cancellation is confirmed.
- If Dodo collects a payment before the cancellation reaches it, Lectern honors that payment and starts a new paid period from the payment date.

## 4. Refund Window and Policy

- Keep Dodo's default **30-day** refund window after payment.
- Policy: **Unused credits are never refunded.** Staff issue a refund only when required by law or to correct a Lectern billing mistake, and staff set the exact amount in Dodo's dashboard.
- Full refunds trigger a full reversal in Lectern; partial refunds appear in the billing report for manual credit review. See [Issuing a refund](billing-operations.md#2-issuing-a-refund).

## 5. Customer Emails (Dodo vs Lectern)

Turn on **all** payment emails in Dodo, including failed payments. Leave product-usage and terms-change notices to Lectern (sent through Brevo) so customers never receive duplicates.

| Notice | Sender | Setting |
| --- | --- | --- |
| Payment receipt | Dodo | **On** in Dodo |
| Refund notice | Dodo | **On** in Dodo |
| Renewal reminder | Dodo | **On** in Dodo |
| Failed payment | Dodo | **On** in Dodo (required) |
| Plan changed | Dodo | **On** in Dodo |
| Cancellation confirmation | Dodo | **On** in Dodo |
| Low credits (default 20% of monthly credits, once per credit month) | Lectern via Brevo | Controlled by `/admin/config` (`notices.lowCredits`) |
| Pack credits expiring (default 14 and 3 days before expiry) | Lectern via Brevo | Controlled by `/admin/config` (`notices.packExpiring`) |
| Price or monthly credits changing at next renewal | Lectern via Brevo | Controlled by `/admin/config` (`notices.termsChanging`) |
| Paid access ended | Lectern via Brevo | Controlled by `/admin/config` (`notices.accessEnded`) |

## 6. Automatic Visa Refunds

- When Dodo processes an **automatic Visa refund**, it reports the event to Lectern as a **lost dispute**.
- Lectern handles it automatically as a full reversal: unused credits from that purchase are removed, access granted by that payment ends (any earlier still-valid term continues until its own end), and the subscription renewal is stopped in Dodo.
- Spent credits never become a debt.

## 7. Customer Portal Cancellation Settings

- Turn **immediate cancellation OFF** in Dodo's customer portal settings.
- Lectern **never links** to Dodo's customer portal. Account owners cancel, undo cancellations, change plans, update their payment card, and download invoices directly inside Lectern.

## 8. Checkout Restrictions (Adaptive Currency, Discounts, Email Editing)

- **Adaptive Currency: OFF.** V1 launches in **USD only**.
- **Discount codes: OFF.** V1 does not offer discount codes.
- **Email editing at checkout: OFF.** Checkout binds to the account's verified Dodo customer record so Dodo payment emails always reach the account owner.

## 9. Webhook Endpoint and Secrets

- **Webhook endpoint URL:** `POST <api-origin>/webhooks/dodo` (for staging: `https://api-staging.<base-domain>/webhooks/dodo`).
- **Signing secret:** Copy the Standard Webhooks signing secret into **Infisical** under `DODO_WEBHOOK_SIGNING_SECRET`.
- **API key:** Store the mode-appropriate API key in **Infisical** under `DODO_API_KEY`. The API refuses to start with a live key outside production or with a test key in production.
- **30-second deadline:** Dodo requires webhook requests to complete within **30 seconds**. Lectern verifies the signature and timestamp over the raw body, fetches current state from Dodo outside a transaction, writes the event and sync result in a single transaction, and returns success (or `503` on sync failure so Dodo retries).
- **Email sender configuration:** Store `BREVO_API_KEY` in Infisical and configure `BREVO_SENDER_NAME` and `BREVO_SENDER_EMAIL` in deployment settings for Lectern-sent notices.

## 10. Pre-Flight Checklist

- [ ] Monthly and annual products created per plan; one-time products created per pack (USD, tax excluded).
- [ ] Old products left active until zero subscribers reference them.
- [ ] Grace period set to 7 days with cancel at the end.
- [ ] Failed-payment retry settings verified against the 7-day grace window.
- [ ] Refund window confirmed at 30 days.
- [ ] All six Dodo customer emails switched on (especially failed payment).
- [ ] Customer portal immediate cancellation switched off.
- [ ] Adaptive Currency, discount codes, and email editing switched off.
- [ ] Webhook endpoint registered at `POST <api-origin>/webhooks/dodo`.
- [ ] `DODO_API_KEY` and `DODO_WEBHOOK_SIGNING_SECRET` synced from Infisical.
