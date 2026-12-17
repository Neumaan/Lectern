# Security rules

The repository rules in `AGENTS.md` are the baseline for code. This document records the product-level decisions that affect security.

## Graded decisions

- Authentication and session handling go through an adapter selected by configuration; no custom token or password code.
- Share links enforce their configured role, password, expiry and download permissions.
- Configuration is validated with Zod on read. Invalid configuration blocks use.
- The converter endpoint and timeout are configuration. The converter key is a secret and is never written to source, documentation or logs.
- Product analytics and flags use hosted PostHog.
- Apply configurable upload size, source count, generation and spend limits. Validate file types before processing uploads. Moderate prompts and outputs and provide a report action on shared decks.
- Give support limited, audited access to job state and billing corrections. Keep private deck content outside routine support access.

## Customer content and external research

Keep private source material out of external search queries whenever a public-safe query can answer the research question. When private names, figures or text are necessary, show the exact proposed query and obtain the account owner's approval before sending it. Verify how the selected model, converter and search providers may retain and use content before processing real customer material. [Approved decision](../00-grilling-decision-log.md#29-customer-and-operator-readiness)

## Shared artifact reports

Send guest reports to the staffed support inbox. Authorized staff can disable guest access to the reported artifact through an audited action. Only authorized staff can restore access after a staff action disables it.

## Exclusions

Third-party parser choices have not been graded.

Decisions: [D-006](../01-decisions/D-006-sharing-and-comments.md), [D-009](../01-decisions/D-009-config-driven-runtime.md), [D-013](../01-decisions/D-013-evidence-grading.md), [D-016](../01-decisions/D-016-converter-contract.md).
