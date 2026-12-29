# Phase 6 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## 35. Phase 6 accounts, access and security baseline

### Round 1 decisions

- **Grade:** C — confirmed by the owner in Phase 6 grilling round 1 on 2026-12-28

- **Q1.** Create the internal user and its personal **Tenant** on the first verified request, idempotently on the server. Use Clerk webhooks only to sync bans, deletions and email changes.
- **Q2.** A verified email address identifies one Lectern account. Email-code and Google sign-in with the same verified address open the same account and its **Decks**.
- **Q3.** Recovering access means signing in with the other method on the same verified address, for example an email code when Google sign-in is unavailable. A customer who loses the address itself cannot have the account moved to them by support in V1. Resolves OQ-5 from the drafted open questions.
- **Q4.** Customers sign in with an email code or Google only. V1 offers no customer second factor. Resolves OQ-4 from the drafted open questions.
- **Q5.** Keep Clerk's default 7-day session. The **Workspace session** renews silently while the Clerk session is valid, so customers sign in again about weekly. Signing out or a ban ends both at once. Supersedes the 8-hour absolute default in drafted OQ-1. Q18 sets the staff case and Q37 caps the age.
- **Q6.** Keep [Phase 5 Q53](../phase-5-environments-ci-and-staging/decisions.md#round-5-decisions) when a session ends mid-edit: redirect to `/sign-in` and open `/app` afterwards. Autosave limits the loss, and running generations continue.
- **Q7.** The profile page is V1. It shows an editable display name, seeded from Google where available, and the Google avatar where available, with no avatar upload. The email is read-only on the page. Changing it goes through Clerk with verification of the new address. The internal user ID never changes. Resolves OQ-9 from the drafted open questions.
- **Q8.** Saved preferences are per user: deck language, defaulting to the browser language or English; regional formatting, defaulting from the browser; and saved personal instructions in plain text up to 2,000 characters, applied only to new **Chats**. Q20 and Q21 refine the language list and add a time zone. Resolves drafted OQ-8.
- **Q9.** Staff sign in through the same Clerk instance as customers. Staff permissions live in Lectern's database and only the owner grants or revokes them, through an audited command. The staff console runs at `/admin` on the workspace host. Resolves OQ-10 from the drafted open questions.
- **Q10.** Staff need a Clerk second factor. Build it on the development instances now. The owner holds Clerk Pro, which covers it in production (round 3).
- **Q12.** Staging stays Invite-only. Prove sign-up locally against the Clerk development instance and prove account creation through a tester's first staging sign-in. Open public sign-up in production in Phase 15. Q22 amends this with invitation sign-up.
- **Q13.** Phase 6 writes the security incident runbook: revoke sessions, ban a user, rotate a secret in Infisical, disable guest access to an artifact and publish a known-good configuration. It rehearses one step. The project owner is the only incident owner until Phase 15 sets response targets and escalation. Resolves OQ-17 from the drafted open questions.
- **Q14.** Phase 6 records the upload, URL and moderation rules and fixtures. Each control lands in `@acme/security` with its first consumer in Phases 10, 11 and 14. Resolves OQ-16 from the drafted open questions.
- **Q15.** Apply the first Upstash rate limits per internal user to signed-in API requests and per client address to the guest share route, with values as **Runtime settings**. Q33 merges this with the drafted limits.
- **Q16.** Banning or removing an **Account owner** ends their sessions at once. Their share links show the unavailable state until staff restore the account, and their data is kept. Support-handled deletion stays in Phase 14.

Q11 was asked on a wrong premise and is replaced by Q17.

### Round 2 decisions

- **Grade:** C — confirmed by the owner in Phase 6 grilling round 2 on 2026-12-28

- **Q17.** Replaces Q11. `/readyz` accepts only a staff session with the `ops:readiness` **Staff permission** and a **Second factor**, and keeps returning 404 to everyone else. Remove `READINESS_TOKEN` from the API, the secret sync and the runbook. No machine caller uses it: the release smoke only checks the 404.
- **Q18.** Staff workspace sessions last 8 hours and do not renew silently.
- **Q19.** Changing the sign-in email needs a sign-in within the last 10 minutes. Otherwise the customer signs in again first.
- **Q20.** The deck language list offers only languages whose editing and export checks have passed, starting with `en-US`. [Q92](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120)
- **Q21.** Regional formatting also stores an IANA time zone, defaulting to the browser's.
- **Q22.** Amends Q12. `/sign-up` accepts the Clerk invitation ticket from an invitation link, as the only query parameter any sign-in page reads, so live sign-up is proven in Invite-only staging. Resolves OQ-7 from the drafted open questions.
- **Q23.** The Clerk instance's access setting keeps sign-up closed until the launch review. Lectern adds no switch of its own. Resolves OQ-6.
- **Q24.** Account creation records the accepted terms and privacy version and the time. Phase 14 writes the documents.
- **Q25.** The **Second factor** is an authenticator-app code. Clerk backup codes are kept offline with the Phase 5 recovery codes. Staff enroll through Clerk's hosted account pages. Lectern builds only the code-entry step. Resolves OQ-2.
- **Q26.** Publishing, rollback, settings-delivery repair, billing corrections and restoring guest access need a **Second factor** within the last 15 minutes, bounded from 5 to 60 minutes. Viewing history and readiness need a second factor on the session but no recency. Resolves OQ-3.
- **Q27.** The owner grants individual **Staff permissions**, not roles. Phase 6 defines `config:history`, `config:publish`, `config:rollback`, `config:repair` and `ops:readiness`. Later phases add job, billing and report permissions. A removed permission takes effect on the next request.
- **Q28.** Staff configuration actions run in the environment's **Operations tenant**, whose ID is a **Deployment setting**.
- **Q29.** There is no emergency bypass. The owner recovers with offline backup codes or grants permissions to a new account through the CLI with the direct database credentials. Resolves OQ-12.
- **Q30.** Security settings offer one "Sign out of all devices" action and no session list. Resolves OQ-11.
- **Q31.** The rate-limit adapter calls the Upstash REST API through `@acme/http` with one sliding-window script. No new dependency. Resolves OQ-13.
- **Q32.** When Upstash misses its deadline, the request proceeds and Lectern logs a typed `RATE_LIMIT_UNAVAILABLE` warning and a sanitized Sentry event. Resolves OQ-14.
- **Q33.** Merges Q15 and OQ-15. First limits: session exchange 10 per minute and 60 per hour per client address; signed-in API 120 per minute per user; account writes 30 per minute per user; staff commands 20 per minute per user; guest share route 120 per minute per client address. Measure them in the staging rehearsal. Q36 sets their channel.
- **Q34.** Add **Account**, **Internal user**, **Staff member**, **Staff permission**, **Operations tenant**, **Saved preferences** and **Second factor** to the glossary. New text says **Staff member**, not operator. Phase 4 and 5 runbooks change only where Phase 6 touches them. Resolves OQ-18.
- **Q35.** Every value in this phase's decisions is a setting owned by `@acme/config`, with a schema, default and bounds and exactly one channel, as [ADR 0011](../../docs/adr/0011-config-contract-ownership.md) requires. No value is a literal in an app or package. This includes session lifetimes, recency windows, the deck language list, preference bounds, the terms version and rate limits. Q36 assigns each one its channel.

### Round 3 decisions

- **Grade:** C — confirmed by the owner in Phase 6 grilling round 3 on 2026-12-28

- **Q36.** Each Phase 6 value has one channel. Security and operational values are **Deployment settings**: the customer and staff **Workspace session** lifetimes (8 hours, 15 minutes to 24 hours), the customer session maximum age, the email-change sign-in window (10 minutes, 5 to 60), the **Second factor** recency window (15 minutes, 5 to 60), the Upstash endpoint and deadline within the HTTP budget, and the **Operations tenant** ID. Business values are **Runtime settings**: the offered deck languages and fallback (`en-US`), the personal instructions maximum (2,000, bounded 200 to 10,000), the display name length (1 to 80, maximum bounded 1 to 200), the current terms and privacy version, and the five Q33 rate limits. Two rules stay fixed in code because a switch could only weaken them: staff sessions never renew silently, and there is no emergency bypass.
- **Q37.** The customer session maximum age is a **Deployment setting** of 7 days, bounded from 1 hour to 7 days. Silent renewal stops once that long has passed since sign-in, whatever the Clerk session lifetime.
- **Fact, 2026-12-28.** The owner holds the Clerk Pro plan. Clerk MFA ([Q10](#round-1-decisions)) needs no further cost approval, and Clerk's own session lifetime can be set in the dashboard. Keep the Clerk lifetime at or above the customer session maximum age, so Lectern's setting is the one that applies.

### Round 4 decisions

- **Grade:** C — confirmed by the owner in Phase 6 grilling round 4 on 2026-12-28

- **Q38.** Enforce the guest share route limit from Q33, 120 requests per minute per client address, in the API's guest procedures when Phase 13 adds them, and add its **Runtime setting** with that consumer. In Phase 6 the route renders only the unavailable state, calls no API and has nothing to protect. Ticket 26 closes as `wontfix` for Phase 6. [Phase 13 link controls](../phase-13-exports-publishing-and-comments/spec.md#link-controls)

### Delivery decision

- **Grade:** C — confirmed by the owner on 2026-12-29

- **Q39.** Merge the remaining Phase 5 and Phase 6 work into `stage` in one pull request, as a one-time exception to the 400-line limit. Its parts depend on each other, so splitting them now would take more than 70 pull requests. [Phases 1–4](../phase-5-environments-ci-and-staging/decisions.md#round-1-decisions) had the same exception. The limit applies again from Phase 7. [Branch and merge policy](../phase-1-monorepo-and-quality-baseline/spec.md#branch-and-merge-policy)

## D-024 — Authentication adapter

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§13, 25
- **Status:** accepted

### Decision

Clerk is the authentication provider in v1, behind a thin adapter in `@acme/auth`. Domain tables reference an internal `user.id` and never a Clerk id. The adapter is the only place that touches Clerk packages, and its interface is shaped so the provider can be swapped to Better Auth without changing business code.

Launch with email and Google sign-in. Require stronger authentication for privileged internal access.

### Consequences

Provider-specific webhooks, session tokens and OAuth configuration stay inside the adapter. A later migration to Better Auth is a replacement of that adapter plus a user-id mapping, not a rewrite of the application.

## Open questions

None. Rounds 1 to 4 settled every question, including drafted OQ-1 to OQ-18.
