# Phase 11 decisions

[Roadmap](../../docs/roadmap.md) · [Phase specification](spec.md)

## D-017 — Slide format is restricted HTML with a JSON index

- **Grade:** C — confirmed in grilling round 2
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§4, 25–26
- **Status:** accepted

### Decision

A deck is stored as a JSON index plus one restricted-HTML file per slide. The HTML subset is the set the browser renderer and exporters can express. A shared CSS file carries theme tokens.

### Consequences

The exporter reads rendered layout, so the browser and the exported file stay aligned. The earlier claim that a deck is JSON only is research and is not followed. The allowed element and style set is configuration pending further drilling.

Run deterministic render scripts to detect clipping, missing assets and unintended text overlap. Attempt bounded repair, including reflowing or splitting content. Ask before dropping factual material and surface unresolved issues on the affected slide. Validation thresholds are configurable and need fixture results before they are set.

## D-026 — Job execution, rate limits and progress

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§13, 24–27, 29
- **Status:** accepted

### Decision

Jobs run in-process in the main application. A Postgres job table is the source of truth; Upstash Redis holds sliding-window rate limits, job progress state and view counters. Progress and comments reach the browser over server-sent events from the main app with the polling fallback required by D-012. Mastra workflows orchestrate AI steps inside the process. Inngest, BullMQ and a separate queue service are not used.

### Consequences

Job execution stays in the main process. Upstash state is disposable. A lost key does not lose the job record. Persist job and model-attempt state so a restart can recover eligible work without replaying an attempt whose provider outcome is unknown. Reconcile ambiguous model attempts as part of job recovery. Settle completed actions once under the [billing rules](../phase-7-billing-and-credits/decisions.md#consequences). Verify restart recovery and duplicate-charge prevention. Serialize heavy work within the 512 MB budget and measure before raising concurrency.

Use the Vercel AI SDK stream for customer-visible workflow activity. Stream the actual stage, the operation in progress and useful outcomes as work occurs, from reading each source and researching through outlining, sourcing images, writing slides and running layout checks. Emit only stages the workflow actually runs. The outline approval remains the gate before slide writing. Status updates should continue when progress is happening before the first preview or between previews.

When slide writing starts, open the artifact panel and show saved, validated slide previews as they become available, with skeletons for pending slides. On reconnect, restore the current stage, job state and saved slides. On failure, show the affected stage and the available recovery action.

Start with a configurable limit of one active deck generation per account. Keep completed slides when a job stops. Allow cancellation and retry of unfinished slides after reconciling any still-running or ambiguous attempt. Use the [configuration version recorded at job start](../phase-4-api-foundation-and-runtime-configuration/spec.md#rules) for retries of unfinished work.

When an AI provider outage or a reached spend limit prevents new work, pause affected AI actions before reserving credits and show their availability to the customer. Reconcile and settle in-flight work under the billing rules. Keep editing, downloads and sharing available where their dependencies are healthy and the customer's existing permissions allow them.

## D-033 — AI and media adapters

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** [Original discussions](../../docs/archive/research/early-grilling.md) §§13, 25–26; techstack research set
- **Status:** accepted

### Decision

The Vercel AI SDK is the model and streaming interface and Mastra handles agent orchestration. Model names, providers, roles, prompts and limits are runtime configuration. The app selects models internally. The AI can combine supplied material with public web sources while preparing a deck. Retain citations and available source locations with the evidence and surface material contradictions. The search provider remains open. [Job progress](#d-026--job-execution-rate-limits-and-progress) · [Guest citation visibility](../phase-13-exports-publishing-and-comments/spec.md#publishing)

When a slide needs an image and the customer has supplied no suitable asset, source a stock photo or generate an image automatically. Stock photos use **Pexels first, and Unsplash only after production approval**, with attribution and download tracking recorded per asset. The app selects the provider internally. Generated-image provider selection remains open while providers and models are compared.

Source handler assignments and their verification status are recorded in the [import spec](../phase-10-sources-themes-and-brand-kits/spec.md#import). Prompt-injection defences are not graded: we have not tested how many injection types the system can take, so no defence is claimed here.

### Consequences

Use a stronger model role for outlines, slide generation and cloning where that feature is enabled. Use a lower-cost role for simple rewrites and moderation. Cache the shared layout and theme instruction block where the configured provider supports it.
