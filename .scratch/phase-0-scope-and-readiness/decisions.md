# Phase 0 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## 28. Phase 0 scope and billing sign-off

- Approved the existing V1 scope and the three-tier draft test catalog. Plans, prices, billing intervals, credit grants and credit packs are versioned runtime configuration. Both billing intervals grant credits monthly. [Phase 0 record](spec.md#phase-0-scope-and-provider-readiness)
- Use USD as the default and use the configured billing currency for the buyer's country when a currency override exists. [Billing decision](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering)
- Reaffirmed the adopted deployment split. Render runs the Fastify API. Cloudflare Workers hosts Astro and Vite/React. [Final stack](../../docs/archive/original-references/finalstack.md)
- Assigned initial responsibility for provider access, finance, policy and support to the project owner. Phase 0 scope and readiness planning passed on 2026-12-16. [Phase 0 readiness record](spec.md#phase-0-scope-and-provider-readiness)

## 29. Customer and operator readiness

- **Q6.** Before staging, prepare a recovery email outside the Slides domain, backup MFA and a private inventory of critical provider accounts. Rehearse operator recovery. [Phase 5](../../docs/roadmap.md#phase-5-environments-ci-and-staging-skeleton)
- **Q7.** Honor the agreed price, currency and monthly credits for the paid term. Apply new catalog values to new purchases and disclose changes before renewal. [Billing](../phase-7-billing-and-credits/decisions.md#consequences)
- **Q8.** On a full refund or confirmed payment reversal, remove unused credits tied to that purchase with an auditable entry, preserve settled charges and derive access from remaining valid purchases. Spent credits create no customer debt. [Billing](../phase-7-billing-and-credits/decisions.md#consequences)
- **Q9.** Use public-safe queries for external research. Show the query and obtain approval before sending private source details that are necessary for the search. Verify provider retention and use terms before processing real customer material. [Source privacy](../phase-6-accounts-and-access/spec.md#customer-content-and-external-research)
- **Q10.** Pause new AI work on provider outage or spend-limit exhaustion before reserving credits. Settle in-flight work and keep healthy deck features available under the existing access rules. [Job execution](../phase-11-slide-format-and-ai-workflow/decisions.md#consequences-1)
- **Q11.** Run guided usability sessions with five representative users on real, non-sensitive presentation briefs. Observe at least one substantive edit and an export or share, and record friction and rework. [Launch rehearsal](../../docs/testing.md#public-launch-rehearsal)
- **Q12.** After restoring an older database, reconcile payments and credit holds before reopening checkout and AI. Verify that revoked links and deleted decks remain unavailable before resuming guest access. [Recovery rehearsal](../../docs/testing.md#recovery-rehearsal)

## 31. Lectern product direction and V1 scope

- Lectern is the current name for a general-purpose AI artifact workspace. Presentations are the first priority, with Docs next after the PPTX work. The broader direction includes PDF, Sheets and UI design artifacts. The exact Docs release milestone and the PDF and Design workflows still need a decision. [Product identity](#d-001--configurable-product-identity) · [Spec 2](spec.md#spec-2-v1-scope-and-positioning)
- V1 targets a global audience and uses paid-only owner access without a free tier or trial. Spec 26 owns the supported buyer countries and currencies. [Billing](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering) · [Launch markets](../phase-7-billing-and-credits/spec.md#spec-26-launch-markets-pricing-and-finance)
- The public site includes the full V1 page set, including features, templates, use cases and examples, contact, policies, status and changelog. [Public page map](../phase-8-public-website-and-onboarding/spec.md#public-website-and-help)
- Spec 2 omits product-success metrics and the first-month measurement requirement. Use the agreed scope as the basis for functional launch acceptance. [Spec 2](spec.md#spec-2-v1-scope-and-positioning)

## D-001 — Configurable product identity

- **Grade:** C — confirmed in grilling round 4
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§9, 16, 31
- **Status:** accepted

### Decision

Lectern is the current product display name. The name is a runtime configuration value.

### Consequences

Use Lectern for the product and Slides for the presentation artifact type. Changing the public name is a configuration edit.

## D-003 — PDF is an export format

- **Grade:** C — confirmed in grilling round 1
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §1
- **Status:** accepted

### Decision

PDF is produced from an artifact. It is not a fifth artifact type and has no editor.

### Consequences

Each artifact has one canonical source model and multiple exporters. PDF is generated by an exporter chosen from configuration.

## D-013 — Evidence, grades and assumptions are separated

- **Grade:** C — confirmed in grilling rounds 4 and 5
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §8 and §9
- **Status:** accepted

### Decision

Research files are evidence only. A claim enters the specification only after it is verified by execution, by a primary source, or by a confirmed decision. Assumptions live in `assumptions/` at the repository root and are never cited by the specification.

### Consequences

`docs/archive/research/registry.md` indexes evidence by path, hash and byte count. Assumptions are resolved by further grilling and then promoted or deleted. Research files are deleted one at a time after drilling.

## D-014 — Exact duplicates removed by hash

- **Grade:** A — verified by SHA-256 comparison and a post-deletion check
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §8.1
- **Status:** accepted

### Decision

Files with identical SHA-256 hashes were deduplicated. Fourteen duplicate files were removed; one canonical copy of each content was kept. A backup of the kept text files is outside the repository at `C:\Users\Iamha\AppData\Local\Temp\opencode\slides-canonical-backup.zip`.

### Consequences

No duplicate hash groups remain among the research files. Original file names are preserved for the surviving copies.

## D-034 — Out-of-scope stack evidence

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §13
- **Status:** accepted

### Decision

`techstack (7).md` (KDP picture-book studio), `techstack (1).md` (creator platform and link-in-bio SaaS) and `techstack.md` (MagicSlides competitor teardown) describe other products. Their role in Slides is limited to the exclusions already recorded in D-002, D-005, D-008, D-011 and D-015. All eight techstack evidence files are archived outside the repository in `C:\Users\Iamha\Downloads\done\`.

### Consequences

Their product-specific claims cover multiple Render services, four-process stacks, Python services, Google Slides export, real-time collaboration, Next.js and Better Auth. The archive is evidence only. The number of launch plans is governed by [D-025](../phase-7-billing-and-credits/decisions.md#d-025--billing-and-metering).
