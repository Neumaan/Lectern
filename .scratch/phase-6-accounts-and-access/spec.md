# Phase 6 specification

Status: ready-for-agent

[Roadmap](../../docs/roadmap.md#phase-6-accounts-access-and-security-baseline) · [Phase decisions](decisions.md)

Phase 6 turns the Phase 5 approved-tester sign-in into customer accounts. It also connects verified staff identity to the configuration commands that Phase 4 built behind a local harness. Keep every graded decision linked below, including the owner's [Phase 6 rounds](decisions.md#35-phase-6-accounts-access-and-security-baseline), and in the [security rules](#security-rules). Reuse what Phase 5 built, listed in [What Phase 5 already provides](#what-phase-5-already-provides), and do not specify it again. Tickets marked `ready-for-agent` can start now. Tickets marked `ready-for-human` need live accounts. [Phase 6 gate](../../docs/roadmap.md#phase-6-accounts-access-and-security-baseline) · [Route ownership](../phase-8-public-website-and-onboarding/spec.md#signed-in-workspace) · [Provider boundaries](../../docs/testing.md#test-environments-and-provider-boundaries)

## Problem Statement

Phase 5 lets an approved tester sign in with an email code or Google and open the workspace. The private API learns only that a session is valid. It does not know which internal user or **Tenant** the session belongs to, so no private record can be read or written safely. Nobody can create an account, recover access, sign out or keep a preference. Configuration commands still trust an actor that a local harness supplies, and the readiness probe trusts a shared secret. Nothing limits request rates. The owner cannot yet show that an expired session reads nothing private, that a staff member without permission cannot publish settings, or how the team responds to a security incident.

## Solution

A customer creates an account with an email code or Google through Lectern's own screens. Clerk, behind `@acme/auth`, verifies the address. On the first verified sign-in, the API maps the identity provider's user to a new internal user and a personal **Tenant** owned by that **Account owner**. Every private request then runs as that user inside that tenant's context, so row-level security applies. The customer can sign out, and a session that has expired or been revoked reads nothing private. Saved preferences survive reload. A staff member signs in the same way, holds permissions that the server grants and checks, and needs a recent second factor before publishing or rolling back a **Published settings version**. Rate limits, secret handling and the access review cover every new route, and a runbook says what to do when access is abused.

## User Stories

1. As a visitor, I want to create an account with an email code, so that I can use Lectern without a password.
2. As a visitor, I want to create an account with Google, so that I can reuse an identity I already have.
3. As a new customer, I want my account and private workspace created on my first verified sign-in, so that I never set them up by hand.
4. As a customer, I want both sign-in methods on one verified address to open the same account, so that I never end up with two workspaces.
5. As a customer, I want clear pending, rejected, expired and retry states during sign-up, so that a failed challenge does not strand me.
6. As a customer, I want to recover access when one sign-in method stops working, so that I do not lose my decks.
7. As a customer, I want to sign out, so that a shared computer does not keep my workspace open.
8. As a customer, I want an expired session to end cleanly with a way to sign in again, so that I understand why the workspace closed.
9. As a customer, I want my app theme to persist across reloads and devices, so that the workspace looks the way I chose.
10. As a customer, I want my deck language, regional formatting and personal instructions saved, so that new decks start with my defaults.
11. As a customer, I want to see and edit my profile, so that my name and sign-in address are correct.
12. As an **Account owner**, I want my records unreachable from any other account, so that my work stays private.
13. As a **Guest**, I want a share link never to reveal the owner's private workspace, so that I see only what the **Share grant** allows.
14. As a staff member, I want my permissions checked on the server, so that a hidden or forged screen cannot grant me more.
15. As a staff member, I want a second factor before I publish or roll back settings, so that a stolen session alone cannot change production behavior.
16. As a staff member, I want to review configuration history, publish and roll back from the staff console, so that I no longer need the local harness.
17. As a **Staff member**, I want readiness to accept verified staff instead of a shared token, so that one leaked header cannot wake Neon.
18. As a **Staff member**, I want abusive request rates refused, so that one client cannot exhaust sign-in, Clerk or Neon budgets.
19. As a **Staff member**, I want secrets kept out of logs, responses and browser bundles, so that diagnostics never leak credentials.
20. As a reviewer, I want every route listed with its access rule, so that a new route cannot ship without a review.
21. As a later feature author, I want the upload, URL and moderation boundaries written down, so that my workflow inherits the same checks.
22. As the project owner, I want a security incident runbook, so that the team can contain a compromised account or secret.
23. As a release owner, I want account and staff behavior proven on staging with real Clerk sessions, so that offline fakes are not the only evidence.
24. As a developer, I want every account and staff flow runnable offline, so that routine work needs no Clerk, Upstash or Neon credentials.
25. As a customer, I want to stay signed in for up to a week while I keep using Lectern, so that I do not sign in every day.
26. As a customer, I want to change my sign-in email only after a recent sign-in, so that a stolen session cannot take my account.
27. As a customer, I want to sign out of all my devices, so that I can end a session I no longer trust.
28. As the project owner, I want a banned account's sessions and share links to stop working at once, so that removed access is not served.

## Implementation Decisions

The decisions in this section are spec decisions for implementers. They are not graded decisions. Graded decisions are linked where they apply. Where an owner decision is still open, the section names the open question and the tickets that wait for it.

### What Phase 5 already provides

Build on these. Do not change their behavior unless a ticket below says so.

| Area                   | What exists                                                                                                                                                                                                                                                                                                                      | Where it is specified                                                                                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in screens        | Lectern's custom `/sign-in` for email codes and Google with pending, invalid, expired, resend, cancel and provider-failure states, keyboard focus and duplicate-submit prevention. The page ignores every query parameter.                                                                                                       | [Ticket 06](../phase-5-environments-ci-and-staging/issues/06-email-sign-in.md), [ticket 07](../phase-5-environments-ci-and-staging/issues/07-google-and-removal.md)                         |
| Browser adapter        | `@acme/auth-browser` loads Clerk's browser client only on sign-in, with telemetry off and a deadline on each request.                                                                                                                                                                                                            | [Ticket 06](../phase-5-environments-ci-and-staging/issues/06-email-sign-in.md)                                                                                                              |
| Session handoff        | `POST /sign-in/session` on the workspace host trades Clerk's short browser token for a **Workspace session** minted by `POST /private/session/exchange`. The token sits in the host-only `HttpOnly` `lectern_session` cookie. The lifetime is the `workspaceSessionLifetimeSeconds` **Deployment setting** (8 hours by default). | [Ticket 06](../phase-5-environments-ci-and-staging/issues/06-email-sign-in.md), [ADR 0011](../../docs/adr/0011-config-contract-ownership.md)                                                |
| Server adapter         | `@acme/auth` verifies the token's issuer and authorized party and checks the live Clerk session on every private request, so a revoked session fails before its token expires. Clerk identifiers stay inside the adapter.                                                                                                        | [Ticket 05](../phase-5-environments-ci-and-staging/issues/05-workspace-access.md)                                                                                                           |
| Workspace guard        | Signed-out navigation to any private path redirects to exactly `/sign-in`. Successful sign-in always opens `/app`. Missing and inaccessible pages share one 404. Private API calls answer a generic 401 without a valid session.                                                                                                 | [Phase 5 access rules](../phase-5-environments-ci-and-staging/spec.md#browser-and-api-behavior), [round 5 decisions](../phase-5-environments-ci-and-staging/decisions.md#round-5-decisions) |
| Tester removal         | Removing an **Approved tester** bans the Clerk user, which ends live sessions and blocks both methods until reapproval.                                                                                                                                                                                                          | [Round 4 decisions](../phase-5-environments-ci-and-staging/decisions.md#round-4-decisions), [procedure](../../docs/testing.md#remove-or-reapprove-a-tester)                                 |
| Authorization          | `@acme/authz` evaluates owner and guest artifact actions and the separate `config:history`, `config:publish` and `config:rollback` staff permissions, with deny by default.                                                                                                                                                      | [Phase 2 authorization](../phase-2-shared-packages/spec.md#authorization), [Phase 4 Q11](../phase-4-api-foundation-and-runtime-configuration/decisions.md#round-2-decisions)                |
| Configuration commands | `/internal/config/history`, `review`, `publish`, `rollback` and `repair-delivery` with versions, audit and replay receipts. They are mounted only behind the explicit local operator harness.                                                                                                                                    | [Phase 4 request rules](../phase-4-api-foundation-and-runtime-configuration/spec.md#request-and-authorization)                                                                              |
| Fakes                  | The offline Clerk Frontend API fixture (`tests/fakes/clerk-frontend-api.ts`) and backend session fixture (`tests/fakes/clerk.ts`). Hosted environments reject `AUTH_MODE=fake`.                                                                                                                                                  | [Manual local sign-in](../../docs/testing.md#manual-local-sign-in)                                                                                                                          |
| Staging                | A dedicated Clerk development instance with Invite-only access, scoped secrets synced from Infisical, and the release workflow.                                                                                                                                                                                                  | [Ticket 12](../phase-5-environments-ci-and-staging/issues/12-staging-providers.md), [ticket 14](../phase-5-environments-ci-and-staging/issues/14-manual-release.md)                         |

### Accounts and identity mapping

Clerk is the identity provider behind the `@acme/auth` adapter. Domain tables reference the internal `user.id` and never a Clerk ID. [D-024](decisions.md#d-024--authentication-adapter) · [Q108](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) Each launch account has one owner and one personal **Tenant**. [Q71](../../docs/archive/research/early-grilling.md#21-saas-launch-checklist-questions) · [D-025](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering) Primary keys are `uuidv7()` defaults generated in Postgres, and every query over user data runs in a tenant context. [D-023](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage)

- **Records.** Add `app.users`, `app.tenants` and `app.identity_links` in one additive migration. A tenant has exactly one owner, enforced by a unique, non-null `owner_user_id` foreign key. An identity link maps one provider user to one internal user. Its key is `(provider, subject)`, and `provider` is checked against the adapters that exist (`clerk`). Add `NOT NULL`, foreign keys and `CHECK` constraints in this first version, as the repository rules require. Enable and force row-level security on every table that holds tenant data.
- **Who can read the mapping.** The application role (`slides_app`) cannot select from `app.identity_links` directly. Resolving and provisioning go through two database functions that the migration owns: one returns the internal user and tenant for a provider subject, and one creates them if absent. Provisioning is idempotent. Concurrent first sign-ins for one subject produce exactly one user, one tenant and one link. The implementer documents the function ownership and policy wiring in the migration, and Squawk must pass.
- **Where the provider subject lives.** `@acme/auth` declares an account directory port with `resolve` and `provision`. The API composition root implements it with `@acme/db`. The provider subject is an opaque branded value that `@acme/auth` creates and only the port reads. It never appears in a response, a log line, a domain table or `@acme/authz` input. Replacing Clerk then means replacing the adapter and migrating the identity links, as D-024 requires.
- **When an account is created.** `POST /private/session/exchange` provisions the account after Clerk verifies the session and before it mints the **Workspace session**. Sign-up and first sign-in therefore share one path, and no webhook is needed to create an account. Phase 5's rule that successful sign-in never implies provisioning ends here. In staging, only **Approved testers** can obtain a Clerk session, so only they are provisioned. [Round 3 decisions](../phase-5-environments-ci-and-staging/decisions.md#round-3-decisions) · [Round 1](decisions.md#round-1-decisions) Q1
- **One account per person.** Clerk links a Google sign-in to the existing Clerk user with the same verified address. Lectern maps the Clerk user, not the address, so both methods open the same **Account**. Verify the linking behavior with live identities in [ticket 30](issues/30-verify-customer-accounts.md). [Round 1](decisions.md#round-1-decisions) Q2
- **Terms record.** Account creation records the current terms and privacy version from published settings, and the time, when the settings define one. Phase 14 publishes the first version and makes it required before public signup. [Round 2](decisions.md#round-2-decisions) Q24
- **Account status.** An account is `active` or `disabled`. A public `POST /webhooks/clerk` on the API verifies Clerk's Svix signature with WebCrypto and the signing secret, stores the event in the **Operations tenant**'s `app.webhook_events` for replay safety, and handles only `user.updated` and `user.deleted`. A ban or deletion sets the status to `disabled`, and an unban sets it back to `active`. Sessions already end through the live Clerk check. Lectern stores no email address, so an email change needs no sync. Data is kept, and deletion stays support-handled in Phase 14. [Round 1](decisions.md#round-1-decisions) Q1, Q16
- **Principal.** On each private procedure, `@acme/auth` returns a principal with the internal `UserId`, `TenantId`, session expiry and the age of the session's second factor, or nothing. It uses the types from `@acme/ids`. The API puts the principal in request context. Procedures run their queries through `withTenant(principal.tenantId, …)`. The workspace navigation check (`GET /private/session`) stays a provider-only check, so plain navigation never wakes Neon. [Neon budget](../phase-3-database-and-storage/decisions.md#neon-free-compute-budget)
- **Billing handoff.** Checkout metadata carries the internal user ID. [D-025](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering) Phase 6 creates that ID. A new account has no paid entitlement, so authoring stays closed until Phase 7 grants one. The owner actor's `entitlement` field is outside this phase.

### Sign-up, sign-in, verification and recovery

Launch with email and Google sign-in through Clerk, using Lectern's custom interface. [Q108](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [Round 4 decisions](../phase-5-environments-ci-and-staging/decisions.md#round-4-decisions) · [Access and checkout pages](../phase-8-public-website-and-onboarding/spec.md#access-and-checkout)

| Route on the workspace host | Behavior                                                                                                                                                                                                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/sign-up`                  | Public. Email entry, code verification and Google, with the same Lectern controls, states and accessibility rules as `/sign-in`, and the terms notice from published copy. It reads only Clerk's invitation ticket (`__clerk_ticket`) and ignores every other query parameter. A signed-in visitor goes to `/app`. [Round 2](decisions.md#round-2-decisions) Q22, Q24 |
| `/sign-in`                  | Unchanged. An unknown address in the email flow, or a Google account with no Clerk user, offers the sign-up path without saying whether the address exists.                                                                                                                           |
| `/sign-in/google`           | The existing fixed Google return path also completes a Google sign-up through Clerk's transfer step. There is no second callback.                                                                                                                                                     |
| `POST /sign-in/session`     | Unchanged handoff. Provisioning happens inside the exchange it calls.                                                                                                                                                                                                                 |
| `POST /sign-out`            | Same-origin only. Revokes the Clerk session through `@acme/auth`, clears `lectern_session`, and redirects to `/sign-in`.                                                                                                                                                              |

- **Verification.** Clerk verifies the address with an email code or the Google account before a session exists. Lectern never marks an address verified itself. Verification failure never provisions an account or grants access.
- **Who may register.** The Clerk instance's access setting decides who may sign up, and Lectern adds no switch of its own. [Round 2](decisions.md#round-2-decisions) Q23 The staging instance stays Invite-only. A tester signs up from the owner's Clerk invitation link, so live sign-up is proven in staging. [Round 2](decisions.md#round-2-decisions) Q22 A refused sign-up shows one generic message, and it never says whether the address is known. Public signup stays closed until the launch review. [Phase 8 work](../phase-8-public-website-and-onboarding/spec.md#phase-work)
- **Return destinations.** The Phase 5 rules hold for every new route. No sign-up or sign-out route echoes a destination, and successful verification always opens `/app`. [Round 5 decisions](../phase-5-environments-ci-and-staging/decisions.md#round-5-decisions)
- **Recovery.** Lectern has no passwords. A customer who loses one method signs in with the other on the same verified address, for example an email code when Google sign-in is unavailable. The sign-in page says so in published copy. A customer who loses the address itself cannot have the account moved to them by support in V1. The gate's "recover access" is proven by a Google customer signing in with an email code. [Round 1](decisions.md#round-1-decisions) Q3 · [Access and checkout](../phase-8-public-website-and-onboarding/spec.md#access-and-checkout)
- **Copy.** New labels and messages are sign-in copy in the published settings. Each is a **Runtime setting** that `@acme/config` owns, and each new key updates the OpenAPI baseline. Deploy the readers before publishing a version that uses a new key. [ADR 0011](../../docs/adr/0011-config-contract-ownership.md)

### Sessions and expiry

- **Customer lifetime and renewal.** A customer's **Workspace session** token lasts `workspaceSessionLifetimeSeconds` (8 hours). While the Clerk session is active, the workspace renews it silently through `POST /private/session/renew`, so a customer signs in again about weekly. The API verifies the token's signature, issuer and authorized party, accepting a past expiry only on this route, and mints a new token only when the Clerk session is active, the user holds no **Staff permission**, and less than `customerSessionMaxAgeSeconds` (7 days) has passed since the Clerk session began. The cookie's `Max-Age` is the remaining maximum age. The workspace renews when less than half the token lifetime remains or after a 401 from an expired token, so renewal adds at most one account read every few hours. [Round 1](decisions.md#round-1-decisions) Q5 · [Round 3](decisions.md#round-3-decisions) Q37
- **Staff lifetime.** A session whose user holds any **Staff permission** lasts `staffWorkspaceSessionLifetimeSeconds` (8 hours) and never renews. This rule is fixed in code. [Round 2](decisions.md#round-2-decisions) Q18
- **Clerk's own lifetime.** The owner holds Clerk Pro, so Clerk's session lifetime is set in the dashboard. Keep it at or above `customerSessionMaxAgeSeconds`. [Round 3](decisions.md#round-3-decisions)
- **Expiry is checked by Lectern, not only by the SDK.** `@acme/auth` checks the token's `exp` against an injected clock in addition to the SDK's own check. Tests can then prove expiry, renewal and the maximum age with the offline fixture and a fixed clock. An expired, revoked or unknown session gets the generic 401 on private procedures and the `/sign-in` redirect on navigation. It never reaches a database query.
- **Ending a session in the workspace.** When renewal fails or a private procedure returns 401 while the workspace is open, the workspace shows the session-expired state from the [route states](../phase-8-public-website-and-onboarding/spec.md#panels-dialogs-and-route-states). Its single action opens `/sign-in`, and sign-in opens `/app`, as [Phase 5 Q53](../phase-5-environments-ci-and-staging/decisions.md#round-5-decisions) requires. Autosave limits the loss, and running generations continue. The workspace keeps nothing private in browser storage. The guard clears a `lectern_session` cookie that the API rejected. [Round 1](decisions.md#round-1-decisions) Q6
- **Sign-out.** Sign-out ends the current Clerk session. `/app/settings/security` offers one "Sign out of all devices" action, which revokes every Clerk session of the user and clears the cookie. There is no session list. For an incident, staff revoke sessions in Clerk, as the [incident runbook](#incident-response) describes. [Round 2](decisions.md#round-2-decisions) Q30

### Profile and saved preferences

The page map lists preferences as V1 and the profile page as proposed. The profile page is V1 in Phase 6. [Round 1](decisions.md#round-1-decisions) Q7 · [Account and billing pages](../phase-8-public-website-and-onboarding/spec.md#account-and-billing)

| Field                                                           | Source                                                                                                                                                                    | Status                                                                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| App theme: `light`, `dark` or `system` (default `system`)       | The account preference, mirrored to a cookie that a blocking inline script reads before first paint. [Design spec](../../docs/design.md#4-light--dark-mode-specification) | Specified, [ticket 04](issues/04-save-app-theme.md)                                                          |
| Deck language                                                   | One of the offered deck languages, a **Runtime setting** that lists only languages whose editing and export checks passed, starting with `en-US`. The default is the browser language when offered, otherwise the fallback language. [Q92](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) | [Round 1](decisions.md#round-1-decisions) Q8 · [Round 2](decisions.md#round-2-decisions) Q20, [ticket 11](issues/11-save-language-and-region.md) |
| Regional formatting                                             | A locale tag for dates and numbers and an IANA time zone, both defaulting to the browser's | [Round 2](decisions.md#round-2-decisions) Q21, [ticket 11](issues/11-save-language-and-region.md) |
| Saved personal instructions                                     | Plain text up to the configured maximum (2,000 characters by default), applied only to new **Chats** and read from Phase 11 generation onward | [Round 1](decisions.md#round-1-decisions) Q8, [ticket 12](issues/12-save-personal-instructions.md) |
| Profile: display name, avatar, verified sign-in address, linked methods | A display name stored in Lectern within the configured length (1 to 80), seeded from the Google name where available. The Google avatar is shown where available, with no upload. The address and linked methods are read-only, from the adapter | [Round 1](decisions.md#round-1-decisions) Q7, [ticket 13](issues/13-show-and-edit-profile.md) |

- **Storage.** **Saved preferences** live in `app.account_preferences`, keyed by tenant and user, with row-level security, `NOT NULL` defaults and `CHECK` constraints for fixed enumerations such as the theme. The deck language is checked against the published list on write instead of a `CHECK` constraint, because the list is a **Runtime setting**. A read with no row returns the defaults without writing.
- **Changing the sign-in email.** The profile page changes the address through Lectern's own screens. Clerk adds the new address, sends a code to it, makes it primary once verified and then removes the old one. The internal user ID never changes. The action needs a first-factor verification within `emailChangeSignInWindowSeconds` (10 minutes), read from the session's factor-verification age. Otherwise the page asks the customer to sign in again. [Round 1](decisions.md#round-1-decisions) Q7 · [Round 2](decisions.md#round-2-decisions) Q19
- **Avatar images.** The workspace content security policy allows the Google avatar host for images only.
- **Procedures.** `account.preferences.get` and `account.preferences.update` are private oRPC procedures in `@acme/api-contract`. The update validates a partial input with Zod, rejects unknown keys, and writes in the principal's tenant context. It returns the stored result. Neither takes a user or tenant ID as input, so a caller can address only its own record.
- **How the browser reaches private procedures.** The `lectern_session` cookie is host-only on the workspace host, and the API is a different host. The workspace server therefore forwards `POST /private/rpc/*` from the browser to the same path on the API. It sends the cookie as the bearer credential, using the same `Origin` and `Sec-Fetch-Site` same-origin checks as the sign-in handoff. The API refuses `/private/rpc/*` requests that carry a browser `Origin`, as it already does for the exchange. The cookie never becomes readable by scripts, and the API's CORS policy is unchanged. The private guard already applies to `/private/*`. [Ticket 06 comments](../phase-5-environments-ci-and-staging/issues/06-email-sign-in.md#comments)
- **Settings pages.** `/app/settings/preferences` is a protected workspace route. It uses `@acme/ui` controls and the shared route states, and every label comes from published copy. Saving shows a saved or failed state and keeps the input on failure.

### Owner and guest access

- **Owner scope.** The **Account owner** reaches only records in their own tenant. The API enforces this by deriving the tenant from the principal, and the database enforces it through row-level security under the application role. Test both boundaries. [Q29](../../docs/archive/research/early-grilling.md#index-round-4-decisions) · [Access and billing checks](../../docs/testing.md#access-and-billing-checks)
- **Guests.** A **Guest** never holds a **Workspace session**. The share host never receives `lectern_session`, which Phase 5 proved, and no private procedure accepts a guest. Guest access to a published revision stays governed by the **Share grant** and the link controls of D-006, which Phase 13 implements. Phase 6 adds no guest route. [D-006](../phase-13-exports-publishing-and-comments/decisions.md#d-006--role-based-links-guest-comments-view-analytics) · [Guest sharing](../phase-8-public-website-and-onboarding/spec.md#guest-sharing)
- **Same answer for missing and forbidden.** Private procedures keep the generic 401 for a missing session and an identical 404 for missing and inaccessible records. [Round 5 decisions](../phase-5-environments-ci-and-staging/decisions.md#round-5-decisions)
- **Disabled owners.** `@acme/authz` takes the owner's account status as input to guest artifact access and denies every share grant of a `disabled` account with the unavailable result. Phase 13 wires the guest viewer to it. [Round 1](decisions.md#round-1-decisions) Q16

### Staff identity and stronger authentication

Require stronger authentication for privileged internal access. [D-024](decisions.md#d-024--authentication-adapter) · [Q108](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) Phase 6 assigns the configuration permissions to verified staff and deploys `/admin/config`. [Phase 4 Q3–Q4 and Q11](../phase-4-api-foundation-and-runtime-configuration/decisions.md#33-phase-4-api-foundation-and-runtime-configuration) Readiness moves from the shared token to verified staff identity. [Phase 5 Q11](../phase-5-environments-ci-and-staging/decisions.md#round-1-decisions) · [Round 2](decisions.md#round-2-decisions) Q17

- **Staff are accounts with grants.** A **Staff member** signs in through the same Clerk instance and owns an ordinary **Account**. **Staff permissions** live in `app.staff_grants`, one row per user and permission, with an append-only `app.staff_grant_audit`. The owner grants individual permissions, not roles. Phase 6 defines `config:history`, `config:publish`, `config:rollback`, `config:repair` and `ops:readiness`. Delivery repair moves from the publish or rollback permission to `config:repair`. Later phases add support, billing-correction and moderation permissions with their own workflows. [Round 1](decisions.md#round-1-decisions) Q9 · [Round 2](decisions.md#round-2-decisions) Q27 · [Internal admin and support](../phase-8-public-website-and-onboarding/spec.md#internal-admin-and-support)
- **Granting.** A CLI in `tooling/` grants and revokes one permission at a time against a chosen environment. It uses the direct migration credentials and requires a written reason. Each change writes an audit row with the owner-supplied reason and no provider identifiers. The customer workspace never offers a grant action.
- **Where staff actions run.** The configuration tables are tenant-scoped, and the service uses the actor's tenant. A staff actor's tenant must therefore not be the staff member's personal tenant. Otherwise two staff members would write two separate version histories. Staff configuration actions run in the environment's **Operations tenant**. Its ID is a **Deployment setting**, `OPERATIONS_TENANT_ID`, validated as a `TenantId`. It is not an account tenant, so it has no row in `app.tenants` and no owner. [Round 2](decisions.md#round-2-decisions) Q28
- **Building the staff actor.** The API builds the existing `ConfigActor` from the principal, the user's current grants and the operations tenant. A grant removed mid-session takes effect on the next request. No permission comes from Clerk metadata or a client claim.
- **Second factor.** The **Second factor** is an authenticator-app code. Staff enroll on Clerk's hosted account pages, and Clerk backup codes are kept offline with the Phase 5 recovery codes. Lectern builds only the code-entry step in its sign-in. Customers have no second factor. [Round 1](decisions.md#round-1-decisions) Q4, Q10 · [Round 2](decisions.md#round-2-decisions) Q25 Publishing, rolling back, repairing delivery, and the later billing corrections and guest-access restoration need a second factor verified within `staffSecondFactorMaxAgeSeconds` (15 minutes). Viewing history and readiness need a second factor on the session but no recency. [Round 2](decisions.md#round-2-decisions) Q26 The adapter reads the second factor's age from Clerk's factor-verification age claim (`fva`) with the injected clock. Verify the claim against Clerk with live staff identities in [ticket 31](issues/31-verify-staff-access-and-limits.md). A caller without the permission gets the same 404 as a missing route, so the denial does not reveal that a staff route exists. A staff member who holds the permission but whose second factor is missing or stale gets a typed `REVERIFICATION_REQUIRED` 403, so the console can ask for re-verification.
- **Routes.** Configuration commands are mounted whenever a database is configured. They resolve the actor from staff identity, and the local operator harness and the `OPERATOR_HARNESS` variable are removed. Offline tests sign in a fake staff account through the Clerk fixtures and grant it permissions with the CLI. `/readyz` accepts a staff session with `ops:readiness` and a second factor, and it keeps its 404-first behavior. `READINESS_TOKEN` is removed from the API, the secret sync and the runbook.
- **Staff console.** `/admin` and `/admin/config` follow the page map and run on the workspace host. A signed-in visitor without a staff permission gets the generic 404. [Round 1](decisions.md#round-1-decisions) Q9 The console shows history, a review diff against the active version, publish and rollback with reason and idempotency key, and delivery repair, all through the existing command interface. Before publish or rollback, a stale second factor prompts re-verification and then retries the action with the same idempotency key.
- **Recovering staff access.** There is no emergency bypass, and this rule is fixed in code. The owner recovers with the offline Clerk backup codes, or grants permissions to a new account with the CLI and the direct database credentials. [Round 2](decisions.md#round-2-decisions) Q29 · [Recovery rehearsal](../../docs/testing.md#recovery-rehearsal)

### Rate limiting

Upstash Redis holds the sliding-window rate limits. [D-026](../phase-11-slide-format-and-ai-workflow/decisions.md#d-026--job-execution-rate-limits-and-progress) Phase 6 adds the Upstash adapter and its live check with the first rate-limited workflow. [Phase 5 Q13](../phase-5-environments-ci-and-staging/decisions.md#round-1-decisions) Limits are configuration. [D-009](../phase-4-api-foundation-and-runtime-configuration/decisions.md#d-009--everything-is-runtime-configuration) · [Q95](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120)

- **Control.** `@acme/security` starts here with a rate-limit control, which is its first reusable control with a real workflow. [Packages in later phases](../phase-2-shared-packages/spec.md#packages-in-later-phases) It takes a limit key, a subject and an injected clock, and returns allowed or refused with a retry time. The adapter calls the Upstash REST API through `@acme/http` with a deadline and one sliding-window script, with no new dependency. [Round 2](decisions.md#round-2-decisions) Q31 When Upstash misses its deadline, the request proceeds, and Lectern logs a typed `RATE_LIMIT_UNAVAILABLE` warning and a sanitized Sentry event. [Round 2](decisions.md#round-2-decisions) Q32
- **First workflows.** Measure these in the staging rehearsal before launch. Clerk applies its own limits to code delivery and verification attempts. Navigation checks and public settings reads stay unlimited by Lectern. [Round 1](decisions.md#round-1-decisions) Q15 · [Round 2](decisions.md#round-2-decisions) Q33

| Workflow | Default limit | Counted per | Ticket |
| --- | --- | --- | --- |
| Session exchange and renewal | 10 per minute and 60 per hour | client address | [25](issues/25-limit-api-requests.md) |
| Signed-in API requests | 120 per minute | internal user | [25](issues/25-limit-api-requests.md) |
| Account writes | 30 per minute | internal user | [25](issues/25-limit-api-requests.md) |
| Staff commands | 20 per minute | internal user | [25](issues/25-limit-api-requests.md) |
| Guest share route | 120 per minute | client address | [26](issues/26-limit-guest-share-route.md), which waits for [Q38](decisions.md#open-questions) |
- **Refusal.** A refused request gets 429 with `Retry-After` and the generic error shape, and the workspace shows a retry state. The refusal names no limit and no other subject.
- **Settings.** The limits are **Runtime settings** in a new `policies.ts` in `@acme/config`, as ADR 0011 assigns to Phase 6, and the public settings projection never includes them. A staff member with `config:publish` can change them, which needs a recent second factor and is audited. The Upstash endpoint and deadline go in `providers.json` and `parseProvidersEnv`. The token is a secret. The API's provider budget must not exceed its HTTP budget. [Round 3](decisions.md#round-3-decisions) Q36 · [ADR 0011](../../docs/adr/0011-config-contract-ownership.md) · [D-036](../phase-5-environments-ci-and-staging/decisions.md#d-036--provider-budgets-never-exceed-the-process-http-budget)

### Settings introduced in Phase 6

Every Phase 6 value is a setting that `@acme/config` owns with a schema, default and bounds, and exactly one channel. No app or package holds one as a literal. Deploy readers before publishing a version that uses a new runtime key. [Round 2](decisions.md#round-2-decisions) Q35 · [Round 3](decisions.md#round-3-decisions) Q36 · [ADR 0011](../../docs/adr/0011-config-contract-ownership.md)

| Setting | Default | Bounds | Channel |
| --- | --- | --- | --- |
| `workspaceSessionLifetimeSeconds` (exists, customers) | 28,800 | 900–86,400 | Deployment |
| `staffWorkspaceSessionLifetimeSeconds` | 28,800 | 900–86,400 | Deployment |
| `customerSessionMaxAgeSeconds` | 604,800 | 3,600–604,800 | Deployment |
| `emailChangeSignInWindowSeconds` | 600 | 300–3,600 | Deployment |
| `staffSecondFactorMaxAgeSeconds` | 900 | 300–3,600 | Deployment |
| Upstash endpoint and deadline | Per environment | Deadline within the HTTP budget | Deployment |
| `OPERATIONS_TENANT_ID` | Per environment | A valid `TenantId` | Deployment |
| Offered deck languages and fallback language | `["en-US"]`, `en-US` | Verified languages only; the fallback is offered | Runtime |
| Personal instructions maximum length | 2,000 | 200–10,000 | Runtime |
| Display name maximum length | 80 | 1–200 | Runtime |
| Current terms and privacy version | None until Phase 14 | A non-empty version label | Runtime |
| Rate limits in `policies.ts` | [First workflows](#rate-limiting) | Set in `@acme/config` | Runtime |

Two rules stay fixed in code, because a switch could only weaken them: staff sessions never renew, and there is no emergency staff bypass.

### Secret handling

- Server secrets (`CLERK_SECRET_KEY`, `CLERK_JWT_KEY`, the Clerk webhook signing secret, the Upstash token and the database URLs) come only from the app's env module and are synced from Infisical. `READINESS_TOKEN` is removed. Ordinary CI holds none of them. [Phase 5 environment rules](../phase-5-environments-ci-and-staging/spec.md#environment-and-operator-access) · [PR checks](../../docs/testing.md#pull-request-checks)
- Logs redact `authorization`, `cookie` and `set-cookie`, and `@acme/logger` already does. Extend redaction to every new header or field that carries a credential, and test it with a recorded log line.
- No response, error body, Sentry event or log line contains a token, cookie value, provider subject or secret. Configuration errors name the field, never the value. [Phase 5 environment rules](../phase-5-environments-ci-and-staging/spec.md#environment-and-operator-access)
- The built workspace, site and Worker bundles contain no server-only variable name or value. Only the Clerk publishable key and public origins reach the browser.
- Rotation follows the secret sync's 90-day stale report. The runbook lists the rotation steps for the Clerk keys, the webhook signing secret and the Upstash token, and the check that the old value no longer works. [Staging services](../../docs/testing.md#staging-services)

### Upload, URL and moderation boundaries

Phase 6 writes these boundaries down. Each control lands in `@acme/security` with its first consumer, so no control ships unused. [Round 1](decisions.md#round-1-decisions) Q14

| Boundary                | Rule every consumer must follow                                                                                                                                                                                                                                              | Graded source                                                                                                                     | First consumer                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Uploads                 | Enforce the configured size, source-count and text caps before storage or processing. Check the file's actual type against the handler's allowed types before processing. Refuse with a typed error that names the limit, and never write a partial object.                  | [Security rules](#graded-decisions) · [Q95, Q115](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120)        | [Spec 8, Phase 10](../phase-10-sources-themes-and-brand-kits/spec.md#spec-8-source-intake-research-and-citations)         |
| User-supplied URLs      | Fetch only through the separate SSRF-hardened fetcher, never `safeFetch`. Allow `https` and `http` only. Refuse loopback, private, link-local and metadata addresses after DNS resolution and again on each redirect. Bound redirects, response size, content type and time. | [D-022](../phase-4-api-foundation-and-runtime-configuration/decisions.md#d-022--internal-api-contract-and-http-boundary)          | Spec 8, which owns specialized URL handling                                                                               |
| Prompts and outputs     | Moderate prompts and outputs with the lower-cost model role, which configuration selects. A refusal blocks the action before a credit reservation and records no private content in telemetry. No prompt-injection defense is claimed.                                       | [Security rules](#graded-decisions) · [D-033](../phase-11-slide-format-and-ai-workflow/decisions.md#d-033--ai-and-media-adapters) | Phase 11 generation                                                                                                       |
| Shared-artifact reports | Follow [Shared artifact reports](#shared-artifact-reports).                                                                                                                                                                                                                  | [D-006](../phase-13-exports-publishing-and-comments/decisions.md#d-006--role-based-links-guest-comments-view-analytics)           | [Spec 24, Phase 14](../phase-14-privacy-support-and-analytics/spec.md#spec-24-support-moderation-and-billing-corrections) |

The access review records the representative malformed and disallowed fixtures that each owner must pass: an oversized file, a renamed executable, a mismatched type, an internal address, a redirect to an internal address, an oversized response and a refused prompt.

### Access review notes

Write `docs/access-review.md`. It is reviewed before Phase 6 closes and again whenever a route is added.

- One row per route and procedure on every host: path, method, caller, required session, permission, tenant source, rate limit, cache policy and denial response. A Vitest test in `apps/api` fails when a registered Fastify route or contract procedure has no row, or when a row names a route that does not exist.
- Production roles: the database roles and their privileges, the staff permissions and who holds them (by role, not name), and the provider accounts from the Phase 5 inventory. List names and scopes only, never values. [Phase 5 Q15](../phase-5-environments-ci-and-staging/decisions.md#round-1-decisions)
- Support access stays limited and audited, and private deck content stays outside routine support access. [Security rules](#graded-decisions)
- The boundary contracts and fixtures from [the previous section](#upload-url-and-moderation-boundaries).

### Incident response

Write the security section of the runbook in `docs/testing.md`. The project owner is the only incident owner and escalation point until Phase 15 sets response targets, routing and on-call. [Phase 5 Q38–Q39](../phase-5-environments-ci-and-staging/decisions.md#round-2-decisions) · [Spec 28](../phase-15-launch-readiness/spec.md#spec-28-capacity-monitoring-and-recovery) · [Round 1](decisions.md#round-1-decisions) Q13 Phase 6 writes the containment steps that its own controls make possible.

| Incident                                | Containment steps the runbook names                                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Compromised customer session or account | Revoke the user's Clerk sessions or ban the user, and confirm that the old cookie gets 401.                                                       |
| Compromised staff account               | Revoke the staff grants with the CLI, revoke the Clerk sessions, review `staff_grant_audit` and `config_audit`, and roll settings back if needed. |
| Leaked secret                           | Rotate it in the provider and Infisical, run the secret sync, redeploy, and confirm that the old value is refused.                                |
| Suspected cross-tenant exposure         | Preserve the request IDs and sanitized logs, then reproduce under the application role with synthetic tenants. Phase 14 owns customer notice.     |
| Abuse or rate exhaustion                | Lower the affected limit through configuration, and record the change in audit.                                                                   |
| Harmful shared artifact                 | Ban the owner, which disables every share link of the account. Use the targeted staff action once Phase 14 delivers it, as [Shared artifact reports](#shared-artifact-reports) describes. |

A local tabletop rehearsal works through the compromised-staff-account path end to end with the fakes and records the date and result.

## Testing Decisions

Use the built-stack Playwright workflow as the main acceptance test, with real app packages and the approved third-party fakes. Use PGlite for compatible data-layer cases and Postgres 18 for row-level security, the database functions and concurrency. Inject clocks and IDs. Each change starts with a failing behavior test. Never mock a module from this repository. [Verification rules](../../docs/testing.md) · [Access and billing checks](../../docs/testing.md#access-and-billing-checks)

| Proof               | Required observation                                                                                                                                                                                                                                                         |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provisioning        | Concurrent first exchanges for one subject create exactly one user, tenant and link. The application role cannot read the mapping or another tenant's rows.                                                                                                                  |
| Sign-up and sign-in | Email and Google sign-up reach `/app` with a new account. A second sign-in by either method opens the same account. Refused, cancelled and failed states grant nothing and provision nothing.                                                                                |
| Sessions            | With a fixed clock past expiry, navigation redirects to `/sign-in` and private procedures answer 401 before any query. A customer session renews until the maximum age and then fails. A staff session never renews. Sign-out and sign-out of all devices revoke the sessions, and a replay of an old cookie fails. |
| Preferences         | A saved theme survives reload and a fresh browser with the same account, and the first paint matches it. Account A cannot read or change account B's preferences through the API or under the application role.                                                              |
| Staff               | A session without the permission gets the same 404 as a missing route. A permitted session without a recent second factor gets `REVERIFICATION_REQUIRED`. With both it publishes and rolls back once per idempotency key. Removing a grant takes effect on the next request. |
| Readiness           | No credential, a customer session and a staff session without `ops:readiness` all get 404 before database work. A permitted staff session runs the bounded check.                                                                                                            |
| Rate limits         | With the fake and a fixed clock, the limit refuses the next request with 429 and `Retry-After`, then allows again after the window. With the fake unavailable, the request proceeds and logs `RATE_LIMIT_UNAVAILABLE`. |
| Account status      | A correctly signed `user.updated` ban sets the account to `disabled`, an unban restores it, a replay is ignored and a bad signature changes nothing. Guest access to a disabled owner's artifact gets the unavailable result. |
| Email change        | Outside the sign-in window the change is refused and asks for sign-in. Inside it, the new address becomes primary and the internal user ID is unchanged. |
| Secrets             | Recorded logs, error bodies and built bundles contain no credential, cookie value, provider subject or server-only variable.                                                                                                                                                 |

### Approved fakes

Extending a fake is part of the ticket that needs it. Review it in that PR as a fake change.

- `tests/fakes/clerk-frontend-api.ts` gains sign-up attempts for both methods, invitation tickets, Clerk's transfer step, a restricted-registration refusal, the authenticator-code second-factor step and the email-address change flow.
- `tests/fakes/clerk.ts` gains `exp`, `iat` and `fva` claims, session start times, several users, single and all-session revocation and a fixed clock.
- New `tests/fakes/upstash-redis.ts` serves the documented REST commands that the adapter uses, with an injected clock and an unavailable mode. [Ticket 24](issues/24-add-rate-limit-adapter.md)

### Completion evidence

Record the candidate SHA, local check results, the staging account and staff runs with dates and outcomes, the Upstash live check, the access review revision and the tabletop rehearsal date. Leave out credentials, provider identifiers, raw tokens and customer data. Missing live evidence leaves Phase 6 incomplete.

## Out of Scope

- Payment, entitlements, checkout return and credits belong to Phase 7. The public pages and opening public signup belong to Phase 8 and the launch review.
- Account data export and deletion are support-handled and belong to Phase 14. [Spec 23](../phase-14-privacy-support-and-analytics/spec.md#spec-23-data-privacy-retention-and-account-requests) Report intake and staff suspension of guest access also belong to Phase 14.
- Team seats, shared ownership and organizations stay outside V1. [Outside V1](../../docs/product.md#outside-v1)
- The upload, URL and moderation controls ship with their first consumers.
- Production Clerk, production Upstash, incident routing and on-call belong to Phase 15.
- A customer second factor and a list of active sessions are outside V1. [Round 1](decisions.md#round-1-decisions) Q4 · [Round 2](decisions.md#round-2-decisions) Q30

## Vocabulary

The [glossary](../../GLOSSARY.md) now defines **Account**, **Internal user**, **Saved preferences**, **Staff member**, **Staff permission**, **Second factor** and **Operations tenant**. New text says **Staff member**, not operator. Phase 4 and 5 runbooks change only where Phase 6 touches them. [Round 2](decisions.md#round-2-decisions) Q34

## Further Notes

- New dependencies need owner approval. Phase 6 needs none: the Upstash REST calls use `@acme/http`, and the Svix signature check uses WebCrypto. No protected file needs editing. A ticket that finds it needs one stops and reports it.
- The owner holds Clerk Pro, which covers the staff second factor and the session lifetime setting. Any other cost needs owner approval first. [Phase 5 Q23–Q24](../phase-5-environments-ci-and-staging/decisions.md#round-2-decisions) · [Round 3](decisions.md#round-3-decisions)
- Each ticket stays under 400 changed lines of non-generated code, tests included. Split a ticket that grows past that.

## Implementation tickets

Start with 01, 24 and 27. A ticket becomes actionable when all its blockers are complete and, for `needs-info`, when the owner answers its question. The status describes the ticket's scope. It does not grant provider access, dependency approval or permission to edit protected files.

| Ticket | Status | Blocked by |
| --- | --- | --- |
| [01 Provision an internal account for a verified identity](issues/01-provision-accounts.md) | ready-for-agent | None |
| [02 Resolve the account on every private request](issues/02-resolve-principal.md) | ready-for-agent | 01 |
| [03 Read and update preferences through the private API](issues/03-preferences-api.md) | ready-for-agent | 02 |
| [04 Save the app theme from workspace settings](issues/04-save-app-theme.md) | ready-for-agent | 03 |
| [05 Sign up with an email code](issues/05-email-sign-up.md) | ready-for-agent | 02 |
| [06 Sign up with Google](issues/06-google-sign-up.md) | ready-for-agent | 05 |
| [07 Accept a sign-up invitation](issues/07-accept-invitation.md) | ready-for-agent | 05 |
| [08 Expire and end workspace sessions](issues/08-expire-and-sign-out.md) | ready-for-agent | 04 |
| [09 Renew customer sessions up to the maximum age](issues/09-renew-customer-sessions.md) | ready-for-agent | 08, 17 |
| [10 Recover access with the other sign-in method](issues/10-recover-access.md) | ready-for-agent | 06 |
| [11 Save deck language, regional formatting and time zone](issues/11-save-language-and-region.md) | ready-for-agent | 04 |
| [12 Save personal instructions](issues/12-save-personal-instructions.md) | ready-for-agent | 04 |
| [13 Show and edit the profile](issues/13-show-and-edit-profile.md) | ready-for-agent | 04 |
| [14 Change the sign-in email after a recent sign-in](issues/14-change-sign-in-email.md) | ready-for-agent | 13 |
| [15 Sign out of all devices](issues/15-sign-out-everywhere.md) | ready-for-agent | 08 |
| [16 Disable and restore accounts from Clerk webhooks](issues/16-sync-account-status.md) | ready-for-agent | 01, 17 |
| [17 Grant staff permissions to verified accounts](issues/17-grant-staff-permissions.md) | ready-for-agent | 02 |
| [18 Sign in with a second factor](issues/18-second-factor-sign-in.md) | ready-for-agent | 02 |
| [19 Require a recent second factor for staff actions](issues/19-recent-second-factor.md) | ready-for-agent | 17, 18 |
| [20 Serve configuration commands to verified staff](issues/20-staff-config-commands.md) | ready-for-agent | 19 |
| [21 Open the staff console with configuration history](issues/21-staff-console-history.md) | ready-for-agent | 20 |
| [22 Publish and roll back settings from the staff console](issues/22-staff-console-publish.md) | ready-for-agent | 21 |
| [23 Check readiness as verified staff](issues/23-staff-readiness.md) | ready-for-agent | 19 |
| [24 Add the rate-limit adapter](issues/24-add-rate-limit-adapter.md) | ready-for-agent | None |
| [25 Limit session exchanges, API requests, account writes and staff commands](issues/25-limit-api-requests.md) | ready-for-agent | 03, 09, 20, 24 |
| [26 Limit the guest share route](issues/26-limit-guest-share-route.md) | needs-info | 24 |
| [27 Keep secrets out of logs, responses and bundles](issues/27-secret-handling.md) | ready-for-agent | None |
| [28 Record the access review](issues/28-access-review.md) | ready-for-agent | 08, 15, 16, 22, 23, 25 |
| [29 Write and rehearse the security incident runbook](issues/29-incident-runbook.md) | ready-for-agent | 08, 16, 20 |
| [30 Verify customer accounts on staging](issues/30-verify-customer-accounts.md) | ready-for-human | 06, 07, 09, 10, 14, 15, 16, [Phase 5 ticket 15](../phase-5-environments-ci-and-staging/issues/15-live-proof.md) |
| [31 Verify staff access and rate limits on staging](issues/31-verify-staff-access-and-limits.md) | ready-for-human | 22, 23, 25 |
| [32 Verify and record Phase 6 acceptance](issues/32-phase-gate.md) | ready-for-agent | 28, 29, 30, 31 |

## Phase work

1. Extend the Phase 5 Clerk integration through `@acme/auth` to customer email and Google sign-in, verification and recovery. Resolve provider identity to the internal user and tenant on the server.
2. Implement session expiry, profile and saved preferences. Enforce owner and guest access rules and stronger staff authentication on the server. Connect verified staff identity to config publication and rollback.
3. Apply rate limiting, secret handling, and the defensive upload, URL and moderation boundaries. Complete the access review notes needed for later feature routes.

## Spec 4. Accounts, settings, and access

**Depends on.** Specs 1, 15, 19, 20.

**Covers.** Specify email and Google sign-in through Clerk, verification and recovery, session expiry, stable internal identity, profile and saved preferences. Cover guest access, account ownership and stronger staff authentication. [Auth decision](decisions.md#d-024--authentication-adapter) · [Accounts page map](../phase-8-public-website-and-onboarding/spec.md#account-and-billing) · [Detailed decisions](#implementation-decisions)

**Related sources.** [Access and checkout](../phase-8-public-website-and-onboarding/spec.md#access-and-checkout) · [Internal admin and support](../phase-8-public-website-and-onboarding/spec.md#internal-admin-and-support) · [Sign-in and privileged access · Q108](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [Owner and guest model · Q71](../../docs/archive/research/early-grilling.md#21-saas-launch-checklist-questions) · [D-023](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage) · [D-025](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering) · [D-006](../phase-13-exports-publishing-and-comments/decisions.md#d-006--role-based-links-guest-comments-view-analytics)

**Done when.** A customer can create an account, sign in with each supported method, recover access and persist preferences. An expired session cannot read private records, and staff permissions are enforced server-side.

**Open or to verify.** Verify Clerk with the development instances in [ticket 30](issues/30-verify-customer-accounts.md) and [ticket 31](issues/31-verify-staff-access-and-limits.md).

## Spec 22. Application security and incident response

**Depends on.** Specs 1, 19, 20.

**Covers.** Specify tenant isolation, least privilege, credential handling, safe upload and URL boundaries, moderation of prompts and outputs, operational access review, abuse rate limits and incident response. Introduce reusable controls in `@acme/security` with their first real workflow. Spec 8 owns the source-ingestion workflow and its specialized URL handling. [Security](#security-rules) · [Repository rules](../../AGENTS.md#architecture-rules) · [Detailed decisions](#rate-limiting)

**Related sources.** [Internal admin and support](../phase-8-public-website-and-onboarding/spec.md#internal-admin-and-support) · [Defensive controls and audited access · Q115–Q117](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120) · [API and database access checks · Q29](../../docs/archive/research/early-grilling.md#index-round-4-decisions) · [Customer-source handling · Q9](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness) · [Authorization boundary](../phase-2-shared-packages/decisions.md#32-phase-2-shared-packages) · [D-006](../phase-13-exports-publishing-and-comments/decisions.md#d-006--role-based-links-guest-comments-view-analytics) · [D-022](../phase-4-api-foundation-and-runtime-configuration/decisions.md#d-022--internal-api-contract-and-http-boundary) · [D-023](../phase-3-database-and-storage/decisions.md#d-023--persistence-and-object-storage) · [D-024](decisions.md#d-024--authentication-adapter) · [D-026](../phase-11-slide-format-and-ai-workflow/decisions.md#d-026--job-execution-rate-limits-and-progress) · [D-032](../phase-1-monorepo-and-quality-baseline/decisions.md#d-032--quality-gates-guardrails-and-strictness) · [D-033](../phase-11-slide-format-and-ai-workflow/decisions.md#d-033--ai-and-media-adapters)

**Done when.** Account, guest and staff access checks enforce their boundaries. Representative malformed or disallowed uploads and URLs fail safely. Production roles and incident response steps are reviewable.

**Open or to verify.** Prove moderation and defensive AI regressions with launch fixtures in Phase 11. The upload and URL fixtures run with their first consumers in Phase 10. Where the guest share route limit runs is open as [Q38](decisions.md#open-questions).

## Security rules

The repository rules in `AGENTS.md` are the baseline for code. This document records the product-level decisions that affect security.

### Graded decisions

- Authentication and session handling go through an adapter selected by configuration; no custom token or password code.
- Share links enforce their configured role, password, expiry and download permissions.
- Configuration is validated with Zod on read. Invalid configuration blocks use.
- The converter endpoint and timeout are configuration. The converter key is a secret and is never written to source, documentation or logs.
- Product analytics and flags use hosted PostHog.
- Apply configurable upload size, source count, generation and spend limits. Validate file types before processing uploads. Moderate prompts and outputs and provide a report action on shared decks.
- Give support limited, audited access to job state and billing corrections. Keep private deck content outside routine support access.

### Customer content and external research

Keep private source material out of external search queries whenever a public-safe query can answer the research question. When private names, figures or text are necessary, show the exact proposed query and obtain the account owner's approval before sending it. Verify how the selected model, converter and search providers may retain and use content before processing real customer material. [Approved decision](../phase-0-scope-and-readiness/decisions.md#29-customer-and-operator-readiness)

### Shared artifact reports

Send guest reports to the staffed support inbox. Authorized staff can disable guest access to the reported artifact through an audited action. Only authorized staff can restore access after a staff action disables it.

### Exclusions

Third-party parser choices have not been graded.

Decisions: [D-006](../phase-13-exports-publishing-and-comments/decisions.md#d-006--role-based-links-guest-comments-view-analytics), [D-009](../phase-4-api-foundation-and-runtime-configuration/decisions.md#d-009--everything-is-runtime-configuration), [D-013](../phase-0-scope-and-readiness/decisions.md#d-013--evidence-grades-and-assumptions-are-separated), [D-016](../phase-13-exports-publishing-and-comments/decisions.md#d-016--converter-request-contract).
