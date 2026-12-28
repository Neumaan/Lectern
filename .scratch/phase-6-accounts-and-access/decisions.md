# Phase 6 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## D-024 — Authentication adapter

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§13, 25
- **Status:** accepted

### Decision

Clerk is the authentication provider in v1, behind a thin adapter in `@acme/auth`. Domain tables reference an internal `user.id` and never a Clerk id. The adapter is the only place that touches Clerk packages, and its interface is shaped so the provider can be swapped to Better Auth without changing business code.

Launch with email and Google sign-in. Require stronger authentication for privileged internal access.

### Consequences

Provider-specific webhooks, session tokens and OAuth configuration stay inside the adapter. A later migration to Better Auth is a replacement of that adapter plus a user-id mapping, not a rewrite of the application.

## Open questions for the owner

Each question below needs an owner decision. The recommended defaults are recommendations only. None of them is a graded decision until the owner accepts it, and then it is recorded here with its grade and moved out of this section. Tickets that wait for a question have `Status: needs-info`. [Phase specification](spec.md)

### OQ-1. Workspace session lifetime and idle timeout

**Question.** How long does a **Workspace session** last, and should it also end after a period of inactivity? Should staff sessions be shorter than customer sessions?

**Recommended default.** Keep the existing 8-hour absolute lifetime (`workspaceSessionLifetimeSeconds`) for customers and staff, with no idle timeout. Protect staff actions with the second-factor window in OQ-3 instead of a shorter session.

**Trade-off.** One absolute lifetime needs no new setting and no activity tracking, and the API already checks the live Clerk session on every request. An idle timeout narrows the window for an unattended browser but needs either Clerk's inactivity setting or a Lectern activity record, and it signs out customers who leave a tab open during a long edit. A shorter staff session adds a second lifetime setting for little gain once publish and rollback need a recent second factor.

**Waiting.** None. Ticket 08 uses the existing setting. A change is a **Deployment setting** edit.

### OQ-2. Staff second-factor method

**Question.** Which second factor does a staff member use, and how do they enroll it?

**Recommended default.** A time-based one-time code from an authenticator app, with Clerk's backup codes stored offline next to the Phase 5 provider recovery codes. Enroll through Clerk's hosted account pages for the staff member's own user, so that Lectern builds only the code-entry step at sign-in. Confirm the Clerk plan cost before production and approve it first.

**Trade-off.** Authenticator codes work in Lectern's existing custom sign-in with one extra step and are supported by Clerk's custom flows. Passkeys resist phishing better but need a larger custom enrollment and sign-in flow and more browser testing. SMS codes cost money per message and are open to SIM swaps. Hosted enrollment avoids a custom enrollment screen but shows a Clerk-styled page.

**Waiting.** [Ticket 14](issues/14-second-factor-sign-in.md), [ticket 15](issues/15-recent-second-factor.md), [ticket 18](issues/18-staff-console-publish.md).

### OQ-3. Staff second-factor window

**Question.** How recently must a staff member have verified their second factor before publishing, rolling back or repairing settings delivery?

**Recommended default.** 15 minutes, as a **Deployment setting** bounded from 5 to 60 minutes. Viewing history and readiness need a second factor on the session but no recency.

**Trade-off.** A short window limits what a stolen staff session can change, but it makes staff re-verify more often during a busy publication. A long window is more convenient and gives an attacker more time. A Deployment setting keeps the window under security review, as ADR 0011 does for the session lifetime.

**Waiting.** [Ticket 15](issues/15-recent-second-factor.md).

### OQ-4. Second factor for customers

**Question.** May customers add a second factor to their own accounts in V1?

**Recommended default.** No. Customers sign in with an email code or Google only. The sign-in form still handles a second-factor step, because staff accounts need it.

**Trade-off.** Offering it to customers adds enrollment, recovery and support cases, and it may affect the Clerk plan. Not offering it leaves customers relying on their email or Google account security, which Google sign-in already strengthens.

**Waiting.** None. A yes adds a later ticket.

### OQ-5. Account recovery

**Question.** What does "recover access" mean when Lectern has no passwords?

**Recommended default.** A customer who loses one method signs in with the other on the same verified address, for example an email code when Google is unavailable. A customer who loses access to the address itself contacts support, which verifies the person outside the product and changes the address in Clerk. V1 has no self-service address change. The sign-in page links to the help article for both cases.

**Trade-off.** This needs no new Clerk feature and no password code, and it keeps the custom interface small. It makes support handle every lost-address case by hand, which costs support time and needs a written verification procedure. A self-service address change with a code to the new address is friendlier but adds a flow that can be used to take over an account whose session was stolen.

**Waiting.** [Ticket 09](issues/09-recover-access.md).

### OQ-6. Closing sign-up before launch

**Question.** Public signup stays closed until the launch review. Is the Clerk instance's access setting enough, or should Lectern also hide `/sign-up` with its own switch?

**Recommended default.** Rely on the Clerk access setting, which is enforced by the provider and already Invite-only in staging. Do not add a Lectern switch.

**Trade-off.** One control cannot drift from another, and the provider refuses registration even if the page is reached. A Lectern **Runtime setting** could hide the page and its links without a provider change, but it is a second control that could disagree with the provider and a new key in published settings.

**Waiting.** None. A yes adds a small ticket.

### OQ-7. Sign-up in staging

**Question.** The staging Clerk instance is Invite-only, so a tester cannot sign up from an open form. How do testers exercise sign-up in staging?

**Recommended default.** The owner sends a Clerk invitation to each new test address. `/sign-up` accepts the invitation ticket that Clerk adds to the link, as the only query parameter it reads, and completes sign-up with it. Every other parameter is still ignored.

**Trade-off.** This tests real account creation and provisioning on staging and matches how a restricted launch would work. It makes one exception to the rule that sign-in pages ignore query parameters, which needs its own tests. The alternative is that the owner creates users in the dashboard, which proves only first sign-in provisioning and leaves live sign-up unproven until launch.

**Waiting.** [Ticket 07](issues/07-accept-invitation.md), and the sign-up part of [ticket 25](issues/25-verify-customer-accounts.md).

### OQ-8. Preference fields and bounds

**Question.** Which saved preferences does V1 store besides the app theme, and with which values and limits?

**Recommended default.**

- Deck language: a configured list of locale tags, starting with `en-US` only and adding each language as its editing and export checks pass. [Q92](../../docs/archive/research/early-grilling.md#user-decisions-on-q90q120)
- Regional formatting: a locale tag for dates and numbers, plus an IANA time zone, defaulting to the published localization settings.
- Saved personal instructions: plain text up to 2,000 characters, stored now and used from Phase 11 generation onward, with the length bound as a **Runtime setting**.

**Trade-off.** Starting deck languages with `en-US` keeps the list honest but shows a one-item choice. Listing the five planned languages now promises output that has not been verified. Storing instructions before generation reads them lets customers set them early, but nothing uses them yet, and moderation of their content is undecided until Phase 11.

**Waiting.** [Ticket 10](issues/10-save-language-and-region.md), [ticket 11](issues/11-save-personal-instructions.md).

### OQ-9. Profile fields

**Question.** What does the proposed profile page show and let the customer change?

**Recommended default.** An editable display name of 1 to 80 characters, stored in Lectern. Show the verified sign-in address and the linked methods read-only, from the adapter. No avatar upload in V1.

**Trade-off.** A Lectern display name gives later features, such as comment authorship, a name that does not depend on Clerk. Reading the address from the adapter costs one Clerk call per profile view but keeps provider data out of domain tables. An avatar would be the first upload and would pull the upload boundary forward from Phase 10.

**Waiting.** [Ticket 12](issues/12-show-and-edit-profile.md).

### OQ-10. Staff console host

**Question.** Where does `/admin` run?

**Recommended default.** On the existing workspace host, under `/admin`, behind the same session guard plus the staff checks. A signed-in non-staff visitor sees the generic 404.

**Trade-off.** Reusing the workspace host needs no new Worker, domain, certificate or Clerk origin. It shares the session cookie and the browser origin with the customer workspace, so a cross-site scripting flaw in the workspace could reach staff actions. A separate staff host isolates cookies and origins but adds a fifth deployed surface, release identity checks and Clerk configuration.

**Waiting.** [Ticket 17](issues/17-staff-console-history.md), and through it tickets 18 and 19.

### OQ-11. Session management for customers

**Question.** Does V1 offer "sign out everywhere" or a list of active sessions?

**Recommended default.** Not in V1. Offer sign-out of the current session. Staff revoke a customer's other sessions in Clerk on request.

**Trade-off.** The proposed security settings page stays out of scope, and no new provider calls are needed. A customer who suspects a stolen session must contact support instead of acting at once.

**Waiting.** None. A yes adds a ticket for the security settings page.

### OQ-12. Emergency staff access

**Question.** If every staff member loses their second factor, how does the owner regain staff access?

**Recommended default.** No separate path. The owner keeps Clerk backup codes offline with the Phase 5 recovery codes. The owner can also grant `ops:readiness` and configuration permissions to a new account with the CLI, which needs the direct database credentials. [Phase 5 Q15](../phase-5-environments-ci-and-staging/decisions.md#round-1-decisions)

**Trade-off.** No standing bypass exists for an attacker to find. Recovery depends on the offline codes and database credentials that the owner already holds, so losing both would block staff actions until the provider restores the account.

**Waiting.** None.

### OQ-13. Rate-limit implementation

**Question.** Should the adapter use an Upstash SDK or call the Upstash REST API through `@acme/http`?

**Recommended default.** Call the REST API through `@acme/http`, with one script that performs the sliding-window check and its expiry in a single command, and no new dependency.

**Trade-off.** Using `@acme/http` keeps one timeout and error model and needs no dependency approval, but Lectern owns and must test the window algorithm. `@upstash/ratelimit` and `@upstash/redis` bring a maintained algorithm but are two new dependencies to review. They make their own HTTP calls outside `@acme/http`, so the repository's deadline and error rules would apply only around them.

**Waiting.** [Ticket 20](issues/20-add-rate-limit-adapter.md).

### OQ-14. Rate-limit behavior when Upstash is unavailable

**Question.** When Upstash cannot answer within its deadline, does a limited request proceed or fail?

**Recommended default.** Proceed, and log a typed `RATE_LIMIT_UNAVAILABLE` warning and a sanitized Sentry event. Clerk still limits code and sign-in attempts, and staff commands still need a recent second factor.

**Trade-off.** Proceeding keeps sign-in and saving working during an Upstash outage, as D-026 expects for disposable state. It removes abuse protection for the outage. Failing closed protects budgets but turns an Upstash outage into a sign-in outage.

**Waiting.** [Ticket 20](issues/20-add-rate-limit-adapter.md).

### OQ-15. Rate-limit values and channel

**Question.** What are the first limits, and are they **Runtime settings** or **Deployment settings**?

**Recommended default.** Runtime settings in `policies.ts`, with bounds in `@acme/config`, as D-009 treats limits. Start with:

- Session exchange: 10 per minute and 60 per hour per client address.
- Account writes: 30 per minute per internal user.
- Staff commands: 20 per minute per internal user.

Measure them in the staging rehearsal before launch.

**Trade-off.** Runtime settings let the operator respond to abuse without a redeploy and follow D-009. They also mean that a staff member who can publish settings can loosen limits, and ADR 0011 notes that the public settings copy would expose them. Deployment settings keep them under release review but need a redeploy to change during an incident.

**Waiting.** [Ticket 21](issues/21-apply-rate-limits.md).

### OQ-16. Building boundary controls before their consumers

**Question.** Should Phase 6 build the upload, URL and moderation controls now, ahead of the workflows that use them?

**Recommended default.** No. Phase 6 records the rules and fixtures in the access review, and each control lands in `@acme/security` with its first consumer in Phases 10, 11 and 14.

**Trade-off.** Code built with its consumer is tested against real inputs and never sits unused, which Knip would reject. Building early gives later phases a ready control but risks an interface that does not fit the handler that needs it.

**Waiting.** None. A yes adds tickets.

### OQ-17. Incident owners, escalation and response targets

**Question.** Who owns security incidents, how do they escalate, and what response targets apply before launch?

**Recommended default.** Until Phase 15 sets routing and on-call, the project owner is the incident owner and the only escalation point. Contain a suspected staff compromise or leaked secret on the day it is found, and record every incident with date, scope and outcome. Phase 15 replaces this with named owners and launch targets.

**Trade-off.** One owner is honest about a team of one and needs no tooling. It leaves no cover when the owner is unavailable, and a same-day target is a goal, not a measured commitment.

**Waiting.** [Ticket 24](issues/24-incident-runbook.md).

### OQ-18. Vocabulary

**Question.** Which names should the glossary use for the gaps listed in the [specification](spec.md#vocabulary-gaps)?

**Recommended default.** **Staff member** for a person with staff permissions (replacing "operator" in new text), **Operations tenant**, **Account**, **Internal user**, **Saved preferences** and **Second factor**, defined as the specification does.

**Trade-off.** Agreeing on the terms now keeps code, tests and tickets consistent. "Operator" is already used in Phase 4 and 5 text and runbooks, and leaving those unchanged means two words for one role.

**Waiting.** None. Tickets use the working names until the glossary changes.
