# Phase 7 specification

Status: ready-for-agent

[Roadmap](../../docs/roadmap.md#phase-7-billing-credit-wallet-and-transactional-email) · [Phase decisions](decisions.md) · [Refund research](refund-research.md)

Phase 7 lets an **Account owner** pay for Lectern and gives later phases one place to charge for AI work. The [Phase 7 decisions](decisions.md#36-phase-7-billing-credits-and-transactional-email) settle the product rules. [Dodo approval](decisions.md#dodo-account) remains open for live payments. Phase 6 must be merged into `stage` before implementation starts.

## Problem Statement

An **Account owner** can create an account and sign in, but cannot buy anything. The project owner can publish plans and prices, but Lectern has no checkout, billing screens or credit ledger. The access rule for an owner whose paid access has ended exists in `@acme/authz`, but nothing tells it whether an owner has paid. Nobody can see what AI work would cost.

## Solution

An owner picks a **Plan** in Lectern, pays on Dodo's page and returns to working access and credits. Lectern shows the plan, renewal date, credits, expiry and invoices, and lets the owner upgrade, downgrade, cancel or undo a cancellation. Later phases ask one module for an **Estimate**, hold the credits and settle the charge.

The project owner changes plans, prices, credits, packs and rules from the existing settings page. A new price reaches every subscriber at their next renewal without further work. Payment is recorded exactly once, even when Dodo's events repeat, arrive late or never arrive.

## User Stories

### Buying

1. As an **Account owner**, I want to compare the visible plans with monthly and annual prices, so that I can choose one.
2. As an **Account owner**, I want to see "plus tax" and the no-refund rule before I pay, so that nothing surprises me later.
3. As an **Account owner**, I want to pay on a secure hosted page, so that Lectern never handles my card number.
4. As an **Account owner**, I want my access and credits as soon as payment is confirmed, so that I can start.
5. As an **Account owner**, I want a clear state while payment is pending or after it fails, so that I know what to do next.
6. As an **Account owner**, I want a second checkout refused while I have a plan, so that I never pay twice by accident.
7. As an **Account owner**, I want to buy a **Credit pack** with its expiry shown first, so that I can continue when my plan credits run out.

### Credits

8. As an **Account owner**, I want one balance, so that I do not manage several kinds of credit.
9. As an **Account owner**, I want to see how many credits expire and when, so that I can use them in time.
10. As an **Account owner**, I want the credits that expire soonest spent first, so that I lose as few as possible.
11. As an annual subscriber, I want credits every month, so that my year works like twelve monthly plans.
12. As an **Account owner**, I want an **Estimate** before AI work starts, so that I approve the most it can cost.
13. As an **Account owner**, I want unused held credits returned, so that I pay only for the work done.
14. As an **Account owner**, I want a history of estimated and final charges, so that I can check my usage.
15. As an **Account owner**, I want two actions started together never to overspend my balance, so that my credits stay correct.
16. As an **Account owner**, I want failed work that cost nothing to be free, so that I do not pay for an outage.
17. As the project owner, I want started AI work charged when a customer cancels, so that Lectern does not absorb used tokens.
18. As an **Account owner**, I want to be told that a failed or cancelled action can still cost credits, so that I approve with full information.

### Changing and leaving

19. As a monthly subscriber, I want to upgrade at once and keep my unused credits, so that paying more never loses me anything.
20. As an annual subscriber, I want to pay only the difference for the months left, so that I do not pay for my year twice.
21. As an **Account owner**, I want to see the charge, the kept credits and the renewal date before I confirm an upgrade, so that I can decide.
22. As an **Account owner**, I want my old plan kept if the upgrade payment fails, so that I do not lose access.
23. As an **Account owner**, I want to downgrade from my next renewal, so that I use what I paid for.
24. As an **Account owner**, I want to cancel in Lectern and keep access until the paid period ends, so that leaving is easy.
25. As an **Account owner**, I want to undo a cancellation before the period ends, so that I can change my mind.
26. As an owner whose **Paid access** ended, I want to view and delete decks and revoke guest links, so that my work is not trapped.
27. As a returning owner, I want unexpired pack credits to work again when I resubscribe, so that I keep what I bought.

### Payment problems

28. As an **Account owner**, I want a few days to fix a failed renewal, so that a card problem does not stop my work.
29. As an **Account owner**, I want to update my card from the billing page, so that I can fix it myself.
30. As an **Account owner**, I want my invoices in Lectern, so that I can find purchase records.
31. As a disputing customer, I want credits from the disputed purchase frozen rather than my account closed, so that I can keep working.
32. As the project owner, I want credits from a reversed payment removed, so that nobody keeps free credits.
33. As the project owner, I want a banned account's renewal stopped, so that Lectern never bills someone it has locked out.

### Email

34. As an **Account owner**, I want one email when credits run low, so that I can buy more in time.
35. As an **Account owner**, I want a reminder before pack credits expire, so that I can use them.
36. As an **Account owner**, I want an email before a new price is charged, so that I can cancel first.
37. As an **Account owner**, I want an email when paid access ends, so that I understand what changed.
38. As an **Account owner**, I want each notice once and from one sender, so that Dodo and Lectern do not repeat each other.

### Running the business

39. As the project owner, I want to add, hide, reorder and price plans and packs without a deploy, so that I control the offer.
40. As the project owner, I want to change the credit rate, margin, grace, reminders and email wording without a deploy, so that I can tune them.
41. As the project owner, I want a catalog that disagrees with Dodo refused, so that a customer is never shown a price they do not pay.
42. As the project owner, I want a new price to reach current subscribers at their next renewal by itself, so that I do nothing per customer.
43. As the project owner, I want to stop new sales with one setting, so that I can pause sales during a problem.
44. As the project owner, I want to be alerted when Dodo and Lectern disagree and to list the accounts, so that I can fix them.
45. As the project owner, I want to add or remove credits with a reason, so that I can correct a mistake and see who did it.
46. As an **Account owner**, I want my billing records unreachable from any other account, so that they stay private.
47. As a developer, I want every billing flow runnable offline, so that routine work needs no Dodo or Brevo account.
48. As a later feature author, I want one call to hold credits and one to settle them, so that I never reimplement billing rules.

## Implementation Decisions

These are spec decisions for implementers. Graded decisions are linked by their question number and live in [section 36](decisions.md#36-phase-7-billing-credits-and-transactional-email).

### What exists today

- `@acme/config` owns settings, `/admin/config` publishes them as JSON, and every version is kept with an audit trail. Publishing and rollback need a recent **Second factor**.
- `@acme/db` runs every tenant query inside a tenant context with row-level security forced. It already stores webhook events once by provider and event ID.
- `@acme/authz` lets an owner without paid access only view, delete and revoke. No code supplies that state yet.
- The private RPC, rate limits, workspace guard and secret sync from Phases 5 and 6 are reused unchanged.
- [Ticket 02](issues/02-publish-billing-catalog.md) added the billing catalog and credit rules to settings. [Ticket 03](issues/03-check-catalog-against-dodo.md) added `@acme/billing` and the Dodo product check. The billing page follows in ticket 31.

### Modules and seams

Two new packages. Both hide a lot behind a small interface.

**`@acme/billing`** owns catalog checks, orders, subscriptions, paid access, the ledger, settlement, the Dodo adapter and the daily run. Its SQL stays inside the package and runs only through the tenant transaction from `@acme/db`. Migrations stay in `@acme/db`. It takes a database, budgets, secrets, a clock, a settings reader and an email queue. It never reads the environment.

It returns three narrow faces, so each caller learns only what it needs.

| Face       | Caller                                                 | Operations                                                                                                                             |
| ---------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Customer   | Private RPC                                            | Read the billing overview, credits and invoices. Request a change: buy a plan, buy a pack, change plan, cancel, undo, update the card. |
| Work       | AI features from Phase 11                              | Quote an action, hold the approved credits, settle the hold.                                                                           |
| Operations | Webhook route, settings service, timer, owner commands | Sync one purchase from Dodo, prepare a catalog change, run the daily pass, correct credits, report mismatches.                         |

**`@acme/email`** owns templates, the send-once queue and the Brevo adapter. Its interface is two operations: queue a message inside the caller's transaction, and deliver what is due.

Neither package defines a provider port. Dodo and Brevo each have one adapter, so the seam is the HTTP call. Tests put a fake server there, as they do for Clerk and Upstash.

`apps/api` composes both packages and holds the routes and the timer. `apps/web` renders the screens from the private RPC and holds no billing rules.

### Catalog and settings

`@acme/config` owns the billing catalog as one **Runtime setting**. A published catalog replaces the [default catalog](../../packages/config/defaults/plans.json) as a whole. [ADR 0011](../../docs/adr/0011-config-contract-ownership.md)

| Setting                                                                        | Channel    | Starting value                                                                               |
| ------------------------------------------------------------------------------ | ---------- | -------------------------------------------------------------------------------------------- |
| Plans: key, label, visible, order, monthly credits                             | Runtime    | Starter 300, Plus 750, Pro 1,800                                                             |
| Price per plan and interval: Dodo product ID, USD cents, tax included or not   | Runtime    | [Draft catalog](../phase-0-scope-and-readiness/spec.md#draft-test-catalog), tax not included |
| Packs: key, label, visible, order, credits, price, Dodo product ID, days valid | Runtime    | 100 for $6, 500 for $28, 1,500 for $80, 365 days                                             |
| Provider cost covered by one credit, minimum charge per action                 | Runtime    | $0.01, 1 credit                                                                              |
| Estimate margin                                                                | Runtime    | 25%                                                                                          |
| Hold deadline when cost is unknown                                             | Runtime    | 24 hours                                                                                     |
| Grace after a failed renewal                                                   | Runtime    | 7 days                                                                                       |
| Low-credit threshold, pack reminder days                                       | Runtime    | 20%, 14 and 3 days                                                                           |
| New sales allowed: plans, packs and upgrades                                   | Runtime    | Yes                                                                                          |
| Email switch, subject and body per notice                                      | Runtime    | On, English copy                                                                             |
| Daily run time                                                                 | Runtime    | 03:00 UTC                                                                                    |
| Actions kept after paid access ends                                            | Runtime    | View, delete, revoke                                                                         |
| Dodo and Brevo addresses, deadlines, attempts and webhook time tolerance       | Deployment | Dodo test mode, 5 minutes tolerance                                                          |
| Sender name and address                                                        | Deployment | None                                                                                         |
| Dodo API key, Dodo webhook secret, Brevo API key                               | Infisical  | None                                                                                         |

Rules checked when settings are parsed:

- Keys are unique. Amounts are whole cents and credits are whole numbers above zero.
- A plan price is at least $1.00 and a pack price at least $0.50, which are [Dodo's minimums](https://docs.dodopayments.com/features/adaptive-currency).
- Each price shows "plus tax" or "tax included" from its own tax setting.
- For each plan with both intervals, the annual price is below twelve monthly payments. [D-025](decisions.md#consequences)
- The actions kept after paid access ends can only be chosen from view, delete and revoke, so a setting cannot open paid features.

Rules checked when settings are published or rolled back:

- A plan or pack key in the active catalog cannot be removed. Hide it instead.
- Each changed price reads its Dodo product. Publication is refused when price, currency, interval, tax setting or recurring type differ. If Dodo cannot be reached, only the catalog change is refused.
- A price without a product ID can be published, but cannot be sold. This keeps the committed file free of environment-specific IDs. (Q2)

Product IDs, provider cost and margin never appear in a public projection or a customer response.

### Checkout and orders

- An order records what was offered before the customer leaves for Dodo or confirms an upgrade: plan or pack, interval, price, credits, expiry and settings version. The terms come from the order later, so a catalog change during checkout cannot alter them.
- Starting a checkout creates the order, then the Dodo session with the order and tenant references in its metadata. Repeating the request with the same key returns the same session.
- Every call that changes something in Dodo sends a stored [`Idempotency-Key`](https://docs.dodopayments.com/api-reference/idempotency), so a retry after a timeout never repeats it. Dodo keeps a key for 24 hours. After that, read Dodo's state before trying again.
- Each account has one Dodo customer, created with the verified sign-in address. The checkout uses that customer and does not let the address be edited, so Dodo's payment emails reach the account owner.
- The account is found from those references and confirmed against the stored order inside that tenant. The email typed at checkout never identifies an account.
- One account can have one live subscription. A plan checkout is refused while one exists. If two open checkouts are both paid, the first keeps the account. The second grants nothing and appears in the mismatch report, so the owner can cancel and refund it.
- Packs can be bought only with **Paid access**. If access ends before a pack payment is confirmed, the pack is granted and stays unusable until the owner subscribes again. (Q12)
- Discount codes, currency choice and automatic conversion are switched off in the session. (Q4, Q8)
- Returning from Dodo grants nothing. The return page asks the API to sync the order, ignores every query parameter and removes them from the address, because Dodo adds the customer's email there.

### Syncing from Dodo

Every path that learns something about a purchase calls one sync operation: the webhook, the return page, a billing read after a period has ended, and the daily run. [ADR 0013](../../docs/adr/0013-billing-syncs-current-state.md)

1. Read the current subscription or payment from Dodo, outside any transaction.
2. In one transaction, lock the account and compare with what is stored.
3. Write the difference: state, terms, grants, reversals and queued emails.

- Events are hints. Their order does not matter, because the stored result comes from Dodo's current state.
- A read is applied only if it began after the last applied read, so a slow response cannot undo a newer one.
- A plan's monthly grant is unique by subscription and credit month, and its amount comes from the terms in force when that month started. Pack and upgrade grants are unique by payment. Running sync any number of times grants once, including after an annual upgrade.
- The webhook verifies the signature and time over the raw body, reads Dodo, then stores the event and the sync result in one transaction and answers success. A failed sync stores nothing and answers an error, so Dodo's retry does the work again.
- The whole request must finish inside [Dodo's 30-second limit](https://docs.dodopayments.com/developer-resources/webhooks).
- Refund and dispute events lead to a payment, so sync reads that payment and finds the account from it.
- A signed event that matches no known order, subscription or payment is recorded as a mismatch and answered with success. Otherwise Dodo would retry something that can never work.
- A renewal uses the terms Lectern agreed or scheduled for the product Dodo charged. A paid renewal for any other product keeps access and the agreed credits, and is recorded as a mismatch.
- Stored events hold no email, name, address or full payload.

### Subscription states and paid access

| State  | Meaning                                                                 | **Paid access** | New monthly credits     |
| ------ | ----------------------------------------------------------------------- | --------------- | ----------------------- |
| Active | Paid through a future date                                              | Yes             | Yes                     |
| Ending | Cancelled, still inside the paid period                                 | Yes             | Yes, for an annual plan |
| Grace  | Period over, renewal failed or not confirmed yet, within the grace days | Yes             | No                      |
| Ended  | Cancelled period or grace is over, or the payment was reversed          | No              | No                      |

- One function computes the state from stored facts and a clock. Nothing waits for a timer to change it.
- Grace counts from the end of the paid period. Until Dodo reports a failure, the billing page says the renewal is being confirmed instead of showing a payment problem.
- Lectern's grace setting decides access. The runbook sets Dodo's own grace days to match and its action at the end to cancel.
- When grace ends, Lectern also cancels the subscription in Dodo. Dodo can [retry a card for 13 days](https://docs.dodopayments.com/features/recovery/payment-retries), so without this a customer could be charged after losing access, or pay twice after subscribing again. A new plan checkout waits until that cancellation is confirmed.
- Paying during grace restores Active. A payment that Dodo still collects before the cancellation reaches it is honored and starts a new period from its payment date.
- If Dodo cancels a subscription by itself, access lasts until the paid period ends unless the payment was reversed.
- `@acme/authz` receives the result and the configured kept actions. Its evaluator stays pure.
- A disabled account keeps its records and gets no new credits.

### Credits and the ledger

- A **Credit grant** is a batch with a source, amount and expiry. Sources are a plan's credit month, a pack, an upgrade and an owner correction.
- The **Credit ledger** is append-only. Entries record grants, holds, releases, charges, expiries, reversals and corrections. The database role cannot update or delete them.
- Available balance is unexpired, unfrozen grants minus charges and open holds. Without paid access it is shown but cannot be used.
- **Credit month:** it starts on the purchase day of the month, or the last day of a shorter month, always counted from the original day. Plan credits expire when it ends, with no rollover.
- Due annual grants are created when the wallet is read or credits are held. Missed past months are not granted late, because they would already have expired.
- Spend by earliest expiry, then oldest grant. (Q13)
- All balance changes for an account take the same lock. A database check refuses a negative grant balance.

### Estimates, holds and settlement

An action is a list of steps, each with an expected provider cost.

- **Estimate** = expected cost ÷ cost per credit, rounded up, at least the minimum charge.
- **Hold** = Estimate plus the margin, rounded up. The customer sees both, such as "about 40 credits, never more than 50", and approves the higher number.
- A hold records the credit rate, margin and settings version. Later changes never alter it.
- Each step is marked started before its provider call. Settlement depends on that mark.

| Outcome                           | Usage reported | Charge                              |
| --------------------------------- | -------------- | ----------------------------------- |
| Completed                         | Yes            | Actual usage                        |
| Completed                         | No             | Estimate                            |
| Failed, no provider cost          | Not needed     | Nothing                             |
| Failed, provider cost incurred    | Yes            | Actual usage                        |
| Failed, provider cost incurred    | No             | Estimate                            |
| Failed, cost unknown              | No             | Hold for the deadline, then nothing |
| Cancelled                         | Yes            | Actual usage of started steps       |
| Cancelled                         | No             | Estimate of started steps           |
| Cancelled before any step started | Not needed     | Nothing                             |

- When only some steps report usage, add their usage to the estimates of the started steps that did not. Round the total once.
- A charge never exceeds the hold. Lectern logs any excess for the owner. (Q10)
- The minimum charge applies whenever a charge is above zero.
- Settling is final and happens once. A repeat returns the first result. A later usage report updates internal cost records only.
- Credits held before their expiry stay usable for that action. Released credits past their expiry expire at once.
- An action that never reports an outcome, for example after a crash, counts as unknown cost. Its deadline runs from its last started step, or from the hold when no step started.
- A hold that passes the unknown-cost deadline is released on the next wallet read or daily run.
- Holds taken before paid access ends, an account is disabled or a purchase is reversed still settle normally. The returned part follows the state of its grant.
- Phase 7 proves this through the package interface. Phase 11 adds the first real caller and the approval dialog.

### Plan changes

A change is an upgrade when it gives more monthly credits and does not shorten the interval, or when it moves the same plan from monthly to annual. Everything else waits for the next renewal.

| From    | To                             | When         | Payment                            | Credits                                  | Renewal date       |
| ------- | ------------------------------ | ------------ | ---------------------------------- | ---------------------------------------- | ------------------ |
| Monthly | Higher monthly plan            | Now          | Full new price                     | Old credits stay, full new credits added | One month from now |
| Monthly | Same or higher annual plan     | Now          | Full new price                     | Old credits stay, full new credits added | One year from now  |
| Annual  | Higher annual plan             | Now          | Price difference for the time left | Old credits stay, extra credits added    | Unchanged          |
| Any     | Lower plan or shorter interval | Next renewal | New price then                     | New credits then                         | Unchanged          |

- Old credits always keep their original expiry. (Q34)
- For an annual upgrade, the current credit month gets the difference in monthly credits for the days left in it, rounded up. The full new amount starts with the next credit month. Without this, a customer could pay cents on the last day and receive a month of extra credits.
- Example: moving from Starter annual at $144 to Plus annual at $288 with 11 months left costs about $132 before tax. (Q38)
- Before confirming, show the charge with tax from Dodo's preview, the credits kept and added, and the renewal date.
- Dodo's modes are `full_immediately` for monthly upgrades, `prorated_immediately_keep_cycle` for annual upgrades, and `full_immediately` at the next billing date for later changes. [Dodo plan changes](https://docs.dodopayments.com/developer-resources/subscription-upgrade-downgrade)
- The upgrade takes effect only after Dodo confirms payment. Always send `on_payment_failure: prevent_change`, because Dodo's default applies the change even when payment fails.
- After a failed payment the old plan stays, and Lectern cancels the change that Dodo keeps pending, so it cannot be charged later by surprise. A card that needs the customer's confirmation goes through Dodo's payment page.
- An annual difference below Dodo's minimum charge cannot be paid now. Offer the change at the next renewal instead.
- A customer in grace, or with a cancellation set, resolves that first.
- When the renewal payment of a scheduled change fails, [Dodo drops the change](https://docs.dodopayments.com/developer-resources/subscription-upgrade-downgrade) and retries the current plan at its current price. The billing page says so. After payment, Lectern schedules the change again for the following renewal.
- One pending change exists at a time. A new choice replaces it, and the customer can remove it.

### Price changes

Each subscription stores the terms the customer agreed to. The daily run, and a pass right after publication, compare the next renewal with the published price for the same plan and interval.

- When the price differs, Lectern schedules Dodo's change for the next billing date. When only the monthly credits differ, there is nothing to schedule in Dodo. Both queue one "price is changing" email per subscriber, renewal date and new terms.
- A new Dodo product with the same price and credits changes nothing for current subscribers.
- When settings are rolled back, the same comparison removes or replaces the scheduled change.
- A pending downgrade uses the newest price of its target plan.
- Subscriptions that are ending are skipped. Those in grace are tried again after payment.
- Changed monthly credits start at the next renewal, never inside the paid term.
- Hiding a plan does not change its subscribers.

### Refunds, disputes and bans

- Unused credits are never refunded. Staff set the refund amount only when the law requires a refund or Lectern made a billing mistake. Show this policy beside each buy button and before an upgrade. (Q37)
- The project owner issues any refund in Dodo's dashboard. [Dodo allows this for 30 days](https://docs.dodopayments.com/features/transactions/refunds) after payment by default. A partial refund changes nothing by itself and appears in the report, so the owner can correct credits.
- A full refund or lost dispute is a full reversal. It removes the unused credits of that purchase. For a plan payment it also ends the access that payment gave and stops the renewal in Dodo, so a refunded customer is never charged again. Access and terms from an earlier payment that is still valid continue until their own end.
- An open or challenged dispute freezes that purchase's unused credits. A win unfreezes them. A dispute that is lost, accepted or closed without a reply is a loss. Dodo reports its automatic Visa refund as a lost dispute.
- Spent credits never become a debt.
- Disabling an account stops its renewal in Dodo. If that call fails, the daily run tries again. Restoring the account does not turn renewal back on. (Q26)

### Email

| Notice                                                                        | Sender  | Trigger                                                                                                              |
| ----------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------- |
| Receipt, refund, renewal reminder, failed payment, plan changed, cancellation | Dodo    | Dodo's own settings                                                                                                  |
| Low credits                                                                   | Lectern | Available balance, packs included, falls to the threshold share of the plan's monthly credits, once per credit month |
| Pack credits expiring                                                         | Lectern | On each configured day before expiry, only if credits remain                                                         |
| Price is changing                                                             | Lectern | New price or monthly credits apply at the next renewal                                                               |
| Paid access ended                                                             | Lectern | A sync, billing read or daily run first finds the state Ended                                                        |

- A message is queued in the same transaction as its cause, with a unique key. Delivery starts after commit and retries with growing delays while the API runs. The daily run picks up anything left.
- Brevo's docs do not promise duplicate protection for single sends. A timeout after Brevo accepted a message can send it twice. Accept that instead of losing the notice, and send the message key so Brevo can drop a repeat if it supports it.
- Wording comes from settings with a fixed list of placeholders per notice. Unknown placeholders are refused at publication. Values are escaped. Each message has text and simple HTML.
- The recipient is the verified sign-in address, refreshed when the customer opens billing, starts a checkout or changes that address. A change also updates the Dodo customer, so both senders use the same address.
- Logs hold the message key, notice and outcome, never the address or body.

### Daily billing run

An in-process timer starts the run at the configured time. A database lock and a stored date allow one run per day across restarts and instances. On start, the API runs a missed day. The staging API already stays awake through the Cloudflare keep-awake Worker.

The run syncs subscriptions whose period ends or has ended, and orders from the last three days that are still open. That second group matters: a first payment whose event was lost has no subscription to check. It also lists Dodo's refunds and disputes since the last successful run, with one day of overlap, and syncs their payments. It then retries stops and price changes, releases overdue holds, queues reminders, delivers waiting email and stores mismatches. New mismatches send one count to the existing error monitoring, so the owner is told without running the report. It works in small batches, one tenant context at a time, and one failing account does not stop the others. It reads the list of due accounts through a database function that returns tenant IDs only. Outside the run nothing polls the database, so Neon can sleep.

### Data model

New tables in the `app` schema, each with a tenant, row-level security enabled and forced, and constraints from the first migration. Money is whole cents. Provider cost is whole millionths of a dollar. Credits are whole numbers.

| Table                       | Holds                                                                            | Key rules                                              |
| --------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Billing accounts            | Dodo customer reference, notice address, last applied read                       | One per tenant                                         |
| Orders                      | Offered terms for a plan, pack or upgrade, settings version, status, request key | Unique request key per tenant                          |
| Subscriptions               | Dodo subscription reference, state facts, pending change                         | One live row per tenant                                |
| Subscription terms          | Agreed plan, interval, price, credits, start and end                             | No overlapping terms                                   |
| Payments                    | Dodo payment reference, amount, status, reversal and dispute state               | Unique Dodo reference                                  |
| Credit grants               | Source, amount, expiry, frozen                                                   | Unique by subscription and credit month, or by payment |
| Credit holds                | Action, steps, rate, amount, status, deadline                                    | Unique action key per tenant                           |
| Credit entries              | Append-only ledger                                                               | Insert only                                            |
| Email messages              | Notice, key, values, attempts, status                                            | Unique key per tenant                                  |
| Billing runs and mismatches | Run date and findings, in the **Operations tenant**                              | One run per date                                       |

### Routes and procedures

| Interface                                                       | Access                            | Notes                                                          |
| --------------------------------------------------------------- | --------------------------------- | -------------------------------------------------------------- |
| Private RPC for billing overview, credits, invoices and changes | Signed-in owner, own tenant       | Changes use the existing account-write limit                   |
| Private invoice download                                        | Signed-in owner, own payment only | The API fetches the PDF from Dodo and streams it, never cached |
| `POST /webhooks/dodo`                                           | Dodo's signature                  | Same raw-body handling as Clerk's webhook                      |

Add each one to the access review in the ticket that creates it.

### Screens

| Page            | Path                           | Shows                                                                                                            |
| --------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Billing         | `/app/billing`                 | Plans when none is active. Otherwise the plan, renewal or end date, pending change, payment problem and actions. |
| Credits         | `/app/billing/credits`         | Balance, expiry by batch, packs, and history with Estimate and final charge                                      |
| Invoices        | `/app/billing/invoices`        | Payments, refunds and downloads                                                                                  |
| Checkout return | `/app/billing/checkout/return` | Pending, confirmed and failed                                                                                    |

Phase 7 returns a confirmed first payment to the billing page. Phase 8 sends it to `/app/create` when that page exists. Copy comes from published settings. Use `@acme/ui` and cover keyboard, screen reader, loading, empty and error states. Dodo's portal is never linked.

### Owner commands

Two audited commands run with the owner's direct database credentials, like the existing staff-grant command.

- **Correct credits:** account, amount, expiry for added credits, and a required reason. A repeat with the same key changes nothing.
- **Billing report:** lists mismatches, partial refunds, second subscriptions, failed emails and excess usage without names or addresses, and marks a case handled with a reason.

The staff screen, its **Staff permission** and its **Second factor** check arrive with Phase 14. [Phase 6 Q26](../phase-6-accounts-and-access/decisions.md#round-2-decisions)

### Prove in Dodo test mode first

Dodo's docs leave these open. [Ticket 01](issues/01-prove-dodo-behavior.md) records the answers before dependent tickets start.

1. Which events a change scheduled for the next billing date sends, and whether a higher amount needs the customer's approval.
2. Whether an annual upgrade charges what the preview shows and keeps the renewal date, as documented, and what happens when the difference is below the minimum charge.
3. Whether a full refund leaves the subscription active.
4. Whether renewal payments carry the original order references.
5. Whether Dodo's renewal reminder shows the new price.
6. Whether a monthly plan changed to annual with `full_immediately` charges the full year and renews one year later.
7. After a failed upgrade payment, how the pending change is cancelled, and how a card that needs confirmation is completed.
8. What the `dispute.cancelled` and `dispute.expired` events mean for the money, and whether a dispute cancels the subscription.

## Testing Decisions

Test through interfaces that callers use, and assert balances, ledger entries, stored states and sent messages. Do not test private helpers or mock a module from this repository. Inject the clock and IDs. [Verification rules](../../docs/testing.md) · [Billing checks](../../docs/testing.md#access-and-billing-checks)

### Seams

| Seam                                                                  | Proves                                              | Prior art                                    |
| --------------------------------------------------------------------- | --------------------------------------------------- | -------------------------------------------- |
| Built app in a browser, with fake Dodo and Brevo servers              | Buying, upgrading, cancelling and seeing the result | Phase 6 sign-in and preferences journeys     |
| `@acme/billing` interface on real Postgres, with the fake Dodo server | Every rule about money, credits and time            | Account provisioning and webhook event tests |

The second seam exists because dates, races and failures cannot be covered in a browser. `@acme/email` and the webhook route get narrow tests for signature, escaping and retry. Property tests cover the ledger and out-of-order events.

### Required proofs

| Proof               | Required observation                                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Exactly once        | Any order and number of repeated events and syncs, and a sync that fails halfway, ends in the same state, grants and ledger                      |
| Concurrent spending | Parallel holds never exceed the balance, on Postgres 18                                                                                          |
| Settlement          | Every row of the settlement table gives the exact charge and closes the hold once                                                                |
| Credit months       | Purchases on the 29th, 30th and 31st, leap years, and an annual plan over twelve months                                                          |
| Plan changes        | Every row of the plan-change table, a failed payment, and an upgrade minutes before a credit month ends                                          |
| Price change        | Current terms hold until renewal, one email is sent, and a rollback removes the change                                                           |
| Payment problems    | Late confirmation, grace, recovery, end of access with no later charge, dispute won and lost, full and partial refund                            |
| Catalog             | A mismatch with Dodo blocks publication, and other settings still publish when Dodo is down                                                      |
| Isolation           | Account A cannot read or change account B's billing under the application role                                                                   |
| Email               | One message per key, escaped values, and no send for a switched-off notice                                                                       |
| Daily run           | A restart does not repeat or skip a day, one failing account does not stop others, and a lost first payment, refund or dispute event is repaired |
| Privacy             | Logs, stored events and bundles hold no key, address, email body or payment detail                                                               |

### Approved fakes

New fakes follow the published Dodo and Brevo contracts and are reviewed as fake changes.

- **Dodo:** products, checkout page, subscriptions, payments, plan changes, invoices and signed events, with an injected clock, failures and delays.
- **Brevo:** the send endpoint with accepted, refused and timed-out modes, and a readable outbox.

### Completion evidence

Record the candidate revision, local check results, the Dodo test-mode run, one delivered Brevo email and Dodo's approval state, with dates and outcomes only. Missing test-mode evidence leaves Phase 7 incomplete. Missing Dodo approval does not, but it blocks live payments in Phase 15.

## Out of Scope

- Other currencies, discount codes, trials, organization billing and Dodo's portal.
- A form for editing the catalog, and the staff billing screen. (Q29, Phase 14)
- Public pricing, onboarding and `/app/create`. (Phase 8)
- Real AI actions, their final credit prices, and limits on included work. (Phase 11)
- Published legal policies, the customer's recorded consent to them at checkout, and final prices. (Phase 14)
- Live payments. (Phase 15)
- Brevo delivery webhooks. Their documented protection is only an address list, so bounces are checked in Brevo's dashboard.

## Vocabulary

The [glossary](../../GLOSSARY.md) gains **Plan**, **Billing catalog**, **Paid access**, **Grace period**, **Credit**, **Credit grant**, **Credit month**, **Credit ledger** and **Estimate**, and sharpens **Subscription terms**, **Credit pack** and **Credit reservation**. "Hold" in this spec means a **Credit reservation**.

## Further Notes

- No new outside dependency. Dodo and Brevo use `@acme/http`, and signatures use WebCrypto. The two packages add workspace links only.
- No protected file needs editing. The dependency rules already treat `packages/billing` as server-only. Adding `packages/email` to that rule needs a human reviewer, and [ticket 27](issues/27-access-review-and-runbooks.md) raises it.
- Dodo and Brevo budgets must fit the process HTTP budget, like every provider. [ADR 0011](../../docs/adr/0011-config-contract-ownership.md)
- `@acme/logger` must hide Dodo's `webhook-signature` header and Brevo's `api-key` header. Neither is on its list today.
- An older API refuses a settings key it does not know. Deploy the API, site and web before publishing a catalog.
- Each ticket stays under 400 changed lines of non-generated code, tests included. Split one that grows past that.

## Implementation tickets

Tickets 01 and 29 need the project owner. With 02 complete, 03 and 31 can proceed independently. Tickets 31 to 34 were split from 04, 05, 17 and 18 to keep them small, so 30 is still the last to finish. A ticket is ready when everything in its last column is done. For 30, record the approval status from 29 even if Dodo's answer is pending, as described in [Completion evidence](#completion-evidence). The status does not grant provider access, dependency approval or permission to edit protected files.

| Ticket                                                                                       | Status          | Blocked by                             |
| -------------------------------------------------------------------------------------------- | --------------- | -------------------------------------- |
| [01 Prove Dodo's unclear behavior in test mode](issues/01-prove-dodo-behavior.md)            | ready-for-human | None                                   |
| [02 Publish plans, packs and credit rules as settings](issues/02-publish-billing-catalog.md) | done            | None                                   |
| [03 Refuse a catalog that disagrees with Dodo](issues/03-check-catalog-against-dodo.md)      | done            | 02                                     |
| [04 Start checkout for a plan](issues/04-start-plan-checkout.md)                             | ready-for-agent | 03, 31                                 |
| [05 Grant access and credits from a verified payment](issues/05-grant-access-and-credits.md) | ready-for-agent | 04                                     |
| [06 Renew plans and grant credits every month](issues/06-renew-and-grant-monthly.md)         | done            | 05                                     |
| [07 Handle a failed renewal and ended access](issues/07-grace-and-ended-access.md)           | done            | 06                                     |
| [08 Buy a credit pack](issues/08-buy-credit-pack.md)                                         | ready-for-agent | 07                                     |
| [09 Show credits, expiry and history](issues/09-show-credits-and-history.md)                 | ready-for-agent | 06                                     |
| [10 Hold credits for an approved estimate](issues/10-hold-credits.md)                        | done            | 06                                     |
| [11 Settle completed, failed and cancelled actions](issues/11-settle-holds.md)               | done            | 10                                     |
| [12 Release holds whose cost stays unknown](issues/12-release-unknown-holds.md)              | ready-for-agent | 11                                     |
| [13 Cancel a plan and undo it](issues/13-cancel-and-undo.md)                                 | ready-for-agent | 07                                     |
| [14 Upgrade a monthly plan now](issues/14-upgrade-monthly.md)                                | ready-for-agent | 01, 08, 09, 13                         |
| [15 Upgrade an annual plan for the difference](issues/15-upgrade-annual.md)                  | ready-for-agent | 01, 14                                 |
| [16 Downgrade or shorten the plan at renewal](issues/16-change-at-renewal.md)                | ready-for-agent | 01, 14                                 |
| [17 Send an email when paid access ends](issues/17-send-first-notice.md)                     | done            | 07, 33                                 |
| [18 Run billing checks once a day](issues/18-daily-billing-run.md)                           | ready-for-agent | 12, 17, 32                             |
| [19 Apply a new price at each next renewal](issues/19-apply-new-prices.md)                   | ready-for-agent | 16, 18                                 |
| [20 Remind owners about low and expiring credits](issues/20-credit-reminders.md)             | ready-for-agent | 08, 11, 18                             |
| [21 Update the payment card](issues/21-update-card.md)                                       | ready-for-agent | 07                                     |
| [22 Show invoices and downloads](issues/22-show-invoices.md)                                 | ready-for-agent | 05                                     |
| [23 Handle disputes and refunds](issues/23-disputes-and-refunds.md)                          | ready-for-agent | 01, 08, 13                             |
| [24 Stop billing a disabled account](issues/24-stop-renewal-on-ban.md)                       | ready-for-agent | 13, 18                                 |
| [25 Correct an account's credits by command](issues/25-correct-credits.md)                   | done            | 06                                     |
| [26 Deliver Dodo and Brevo secrets to staging](issues/26-provider-secrets-and-budgets.md)    | ready-for-agent | 05, 17                                 |
| [27 Record access rules and billing runbooks](issues/27-access-review-and-runbooks.md)       | ready-for-agent | 15, 19, 20, 21, 22, 23, 24, 25, 26, 34 |
| [28 Verify billing on staging with Dodo test mode](issues/28-verify-billing-on-staging.md)   | ready-for-human | 27                                     |
| [29 Get Dodo's approval for Lectern](issues/29-get-dodo-approval.md)                         | ready-for-human | None                                   |
| [30 Verify and record Phase 7 acceptance](issues/30-phase-gate.md)                           | ready-for-agent | 27, 28, 29                             |
| [31 Show the plans on the billing page](issues/31-show-plans.md)                             | done            | 02                                     |
| [32 Return from checkout to a clear result](issues/32-checkout-return.md)                    | ready-for-agent | 05                                     |
| [33 Keep the billing address current](issues/33-billing-address.md)                          | done            | 05                                     |
| [34 Report billing problems to the owner](issues/34-billing-report.md)                       | ready-for-agent | 18                                     |

## Phase work

1. Publish the three-tier test catalog through runtime configuration. For each tier, annual billing costs less than twelve monthly payments and still grants credits monthly. Verify USD checkout against Dodo test mode. [Draft test catalog](../phase-0-scope-and-readiness/spec.md#draft-test-catalog)
2. Integrate Dodo test checkout and verified webhooks. Handle duplicate and out-of-order events, cancellation, expiry, refunds and payment reversals. Preserve the agreed subscription terms for each paid term when publishing catalog updates. [Billing decision](decisions.md#consequences)
3. Build the wallet, pack expiry, append-only ledger and approval and reservation flow. Charge confirmed billable usage when available. Use the approved estimate for completed work with missing usage and failed generation with known provider cost but missing usage. Release the full hold after failed work with no cost. Late reports leave finalized customer charges unchanged.
4. Configure Dodo to send receipts and payment notices, including failed payments. Send [Lectern's notices](#email) through Brevo in `@acme/email`. Record payout and reporting handoff.
5. Implement the two settlement cases closed in [section 36](decisions.md#36-phase-7-billing-credits-and-transactional-email). Phase 14 confirms final commercial values before the launch configuration is published.

## Spec 5. Plans, subscriptions, and checkout

**Depends on.** Specs 4, 18, 19, 20, 26.

**Covers.** Offer three initial paid plans with common features, monthly and discounted annual billing, monthly credit grants, first checkout, renewals, receipts, self-service cancellation and access expiry. Dodo events trigger a [sync of current state](#syncing-from-dodo) that grants access and credits once. [Billing decision](decisions.md#d-025--billing-and-metering)

**Related sources.** [Access and checkout](../phase-8-public-website-and-onboarding/spec.md#access-and-checkout) · [Account and billing](../phase-8-public-website-and-onboarding/spec.md#account-and-billing) · [Plan tiers and intervals · Q38–Q39](../../docs/archive/research/early-grilling.md#index-round-6-decisions) · [Paid terms and payment reversals · Q7–Q8](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness)

**Done when.** A provider-approved test payment grants the expected access and credits. Duplicate and out-of-order events preserve the correct subscription state. Annual plans issue credits monthly and expired owners have the agreed access.

**Open or to verify.** Final launch prices, allowances and provider-approved payment evidence remain open.

## Spec 6. Credit wallet and settlement

**Depends on.** Specs 5, 18, 19, 20.

**Covers.** Specify estimates and owner approval, reservations, action prices, usage settlement, top-up expiry, ledger history and balance display. Apply the approved estimate to completed actions missing usage and failed jobs with known provider cost but missing usage. Release the full hold if no provider cost was incurred. [Settlement rules](decisions.md#consequences)

**Related sources.** [Account and billing](../phase-8-public-website-and-onboarding/spec.md#account-and-billing) · [Panels, dialogs and route states](../phase-8-public-website-and-onboarding/spec.md#panels-dialogs-and-route-states) · [Approval, expiry and settlement · Q40–Q43](../../docs/archive/research/early-grilling.md#index-round-6-decisions) · [Credit rules · Q110–Q114](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [Credit reversals · Q8](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness) · [D-025](decisions.md#d-025--billing-and-metering)

**Done when.** Tests show exact balances and ledger entries for every [settlement outcome](#estimates-holds-and-settlement) and concurrent retries. A late usage report leaves a finalized customer charge unchanged.

**Open or to verify.** Phase 11 measures final action prices.

## Spec 25. Transactional email and service communications

**Depends on.** Specs 4, 5 and 20 for the Brevo boundary and initial notices in Phase 7. Job notices in Phase 11 use spec 10.

**Covers.** Define applicable account, payment, job and security notices, delivery failures, and maintenance or service-status communications. Use Brevo through `@acme/email` for transactional email and maintain delivery and privacy boundaries. [Email decision](../phase-5-environments-ci-and-staging/decisions.md#d-031--observability-email-and-llm-telemetry)

**Related sources.** [Public website and help](../phase-8-public-website-and-onboarding/spec.md#public-website-and-help) · [Account and billing](../phase-8-public-website-and-onboarding/spec.md#account-and-billing) · [Brevo selection · Q51](../../docs/archive/research/early-grilling.md#19-catalog-decisions-q49q53) · [Renewal disclosures · Q7](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness) · [D-024](../phase-6-accounts-and-access/decisions.md#d-024--authentication-adapter) · [D-025](decisions.md#d-025--billing-and-metering)

**Done when.** Approved test flows exercise required sends and failure states, and logs and mail content contain only the intended data.

**Open or to verify.** Finalize wording, sender identity and verified delivery. [Section 36](decisions.md#36-phase-7-billing-credits-and-transactional-email) settles who sends what and when.

## Spec 26. Launch markets, pricing, and finance

**Depends on.** Spec 2.

**Covers.** Set launch regions and currencies, plan pricing and allowances, unit economics and credit pack assumptions. Define merchant responsibilities, payouts, reporting and bookkeeping with Dodo as merchant of record. [Billing decision](decisions.md#d-025--billing-and-metering) · [Launch operations](../../docs/product.md#launch-support-and-metrics)

**Related sources.** [Test catalog and country currency](../phase-0-scope-and-readiness/decisions.md#28-phase-0-scope-and-billing-sign-off) · [Pricing intervals and pack expiry · Q38–Q42](../../docs/archive/research/early-grilling.md#index-round-6-decisions) · [Paid-term terms and reversals · Q7–Q8](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness)

**Done when.** The supported market and currency list, price and allowance catalog, merchant responsibilities and reporting handoff are agreed and consistent with checkout.

**Open or to verify.** Confirm Dodo's approval, buyer countries and final commercial values. Launch is USD only. Spec 5 can exercise approved test prices before the live catalog is final.
