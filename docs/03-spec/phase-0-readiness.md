# Phase 0 scope and provider readiness

Phase 0 passed on 2026-12-16 in the local planning workspace. The project owner approved V1 scope and the draft test catalog and took initial ownership of provider access, finance, policy and support. The provider table records access evidence and the phase due for each live check. Phase 1 can proceed. [Phase 0 gate](spec-plan.md#phase-0-decide-scope-and-prepare-provider-access) · [Decision log](../00-grilling-decision-log.md#28-phase-0-scope-and-billing-sign-off)

## Approved V1 scope

The approved product direction is a general-purpose paid Slides app for individual account owners across presentation use cases. Public signup and self-service checkout open after the launch rehearsal. An owner can start with a brief and optional source material or a template. They review the editable outline and credit estimate, approve generation, then edit the deck and export it or publish it for guests. A deck is one Slides artifact. A slide is a page within that deck. The feature inventory defines the full launch scope and exclusions. [Launch decisions](../00-grilling-decision-log.md#21-saas-launch-checklist-questions) · [Feature inventory](../feature.md) · [Glossary](../../GLOSSARY.md)

Track checkout completion, elapsed time from the first generation request to the first successful deck export or share, generation failure rate, and generation cost per completed deck including failed attempts during the first month. [Product metrics](product.md#launch-support-and-metrics)

## Draft test catalog

USD is the default billing currency. For an eligible buyer country, use the configured currency for that billing country and fall back to USD when there is no currency override. The United States is the reference market for the USD test catalog. Phase 7 verifies default and country-specific checkout against Dodo test mode. Phase 14 confirms live markets, currencies, prices, limits and pack lifetime. Finance tracks seller verification with Dodo separately. [Billing decision](../01-decisions/D-025-billing.md) · [Dodo country pricing](https://docs.dodopayments.com/features/localized-pricing) · [Dodo account verification](https://docs.dodopayments.com/miscellaneous/verification-process)

The approved draft values below are for test configuration. Tier names, monthly and annual prices, billing intervals, monthly grant amounts, allowances, credit pack values and expiry all come from versioned runtime configuration. All tiers share the same features and issue credits monthly at both billing intervals. This test catalog exercises a 20% annual discount. [Configuration reference](config-reference.md)

| Test tier | Monthly price | Annual price | Credits granted each month |
|---|---:|---:|---:|
| Starter | $15 | $144 | 300 |
| Plus | $30 | $288 | 750 |
| Pro | $60 | $576 | 1,800 |

## Provider access

The adopted deployment split is Fastify on Render and Astro plus Vite/React on Cloudflare Workers. Astro also serves the guest viewer. Neon, R2, Upstash, Clerk, Dodo and Brevo follow the adopted stack. [Final stack](../finalstack.md#3-hosting-and-service-choices) · [Slides stack](tech-stack.md#a-adopted)

The project owner is responsible for each integration in the table. The needed-by phase is its readiness target. Add calendar dates when the build is scheduled. The fallback column identifies contracts or fixtures for the applicable checks. Record sandbox availability per account and keep credentials in the authorized development secret store. [Build phases](spec-plan.md#phase-summary) · [Staging smoke](first-working-scaffold.md#testing-decisions) · [Provider test rules](testing.md#test-environments-and-provider-boundaries)

| Provider or integration | Access status | Needed by | Access to prepare and fallback evidence |
|---|---|---|---|
| Render | Owner reported access earlier. Slides staging unverified. | 5 | Staging deployment access for `apps/api` (Fastify). Use local API smoke evidence until deployment. |
| Cloudflare Workers | Unverified | 5 | Staging deployment access for `apps/site` (Astro) and `apps/web` (Vite/React). Use the local builds until deployment. |
| Neon | Unverified | 5 | Isolated staging project with separate migration and application roles. Use local Postgres and compatible PGlite checks before Neon-specific verification. |
| Cloudflare R2 | Unverified | 5 for scaffold smoke | Isolated staging bucket and scoped access. Use approved storage contract fixtures for routine tests. |
| Upstash | Unverified | 5 for scaffold smoke | Isolated staging Redis for rate limiting. Use approved Redis contract fixtures for routine tests. |
| Clerk | Unverified | 6 | Development instance for email, Google sign-in and recovery. Use its auth contract before authenticated flow checks. |
| Dodo Payments | Public test mode documented. Slides account access unverified. | 7 | Test products, checkout and signed webhook delivery. Use approved payment fixtures before a provider-approved test payment. [Dodo test integration](https://docs.dodopayments.com/developer-resources/integration-guide) |
| Brevo | Unverified | 7 | Development sender and transactional delivery. Use the [Brevo HTTP contract](https://developers.brevo.com/reference/send-transac-email) before sender verification. |
| Xberg | Existing integration documented. Slides test access unverified. | 10 | Run representative text and scanned PDF fixtures through the assigned handler. |
| DocConv / Gogonbutter | Public catalog and historical HTML conversions recorded. Authenticated OCR and export readiness unverified. | 10 for intake and 13 for export | Prepare authenticated requests for OCR, assigned source routes and export. Use the [recorded contract](../01-decisions/D-016-converter-contract.md) until live checks. |
| Web search | Selection open | 10 | Record the chosen provider's test contract and verify source retrieval and citations. |
| Text models | Provider and model selection open | 11 | Prepare both configured model roles and verify streamed results and usage reporting. Use deterministic adapter fixtures before live checks. |
| Stock images | Pexels selected. Slides access unverified. | 11 | Prepare Pexels test access and record attribution. Consider Unsplash only after production approval. |
| Generated images | Provider and model selection open | 11 | Verify image output, failure responses and usage reporting for the chosen provider. Use deterministic adapter fixtures before live checks. |
| Hosted PostHog | Unverified | 14 | Prepare a test project and verify permitted launch analytics. |
| Sentry | Unverified | 15 for launch monitoring | Prepare a staging project and verify error delivery and routing. |
| Langfuse | Optional | If enabled, before live tracing | Confirm the scope of trace data and validate the exporter contract and sampling. |

Earlier readiness evidence comes from the [sandbox decision](../00-grilling-decision-log.md#index-round-4-decisions) and the [converter record](../01-decisions/D-016-converter-contract.md). Model and media selection follows the [AI adapter decision](../01-decisions/D-033-ai-and-media-adapters.md). Monitoring and analytics follow the [observability decision](../01-decisions/D-031-observability-and-email.md).

## Operating ownership

| Responsibility | Owner | First action |
|---|---|---|
| Provider access | Project owner | Check existing development accounts, then confirm staging access and sandbox status. |
| Finance | Project owner | Confirm seller country and Dodo test access, then prepare merchant verification, payouts and reporting. |
| Policy | Project owner | Start review of terms, privacy, acceptable use, content rights, refunds and cancellation. |
| Support | Project owner | Set up the staffed inbox and route escalations for billing, guest reports and data requests. |

Validate each live development integration in its scheduled phase and record the result against the build revision. [Phase 1 local scaffold](spec-plan.md#phase-1-monorepo-and-quality-baseline)
