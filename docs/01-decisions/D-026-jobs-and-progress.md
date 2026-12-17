# D-026 — Job execution, rate limits and progress

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §§13, 24–27, 29
- **Status:** accepted

## Decision

Jobs run in-process in the main application. A Postgres job table is the source of truth; Upstash Redis holds sliding-window rate limits, job progress state and view counters. Progress and comments reach the browser over server-sent events from the main app with the polling fallback required by D-012. Mastra workflows orchestrate AI steps inside the process. Inngest, BullMQ and a separate queue service are not used.

## Consequences

Job execution stays in the main process. Upstash state is disposable. A lost key does not lose the job record. Persist job and model-attempt state so a restart can recover eligible work without replaying an attempt whose provider outcome is unknown. Reconcile ambiguous model attempts as part of job recovery. Settle completed actions once under the [billing rules](D-025-billing.md#consequences). Verify restart recovery and duplicate-charge prevention. Serialize heavy work within the 512 MB budget and measure before raising concurrency.

Use the Vercel AI SDK stream for customer-visible workflow activity. Stream the actual stage, the operation in progress and useful outcomes as work occurs, from reading each source and researching through outlining, sourcing images, writing slides and running layout checks. Emit only stages the workflow actually runs. The outline approval remains the gate before slide writing. Status updates should continue when progress is happening before the first preview or between previews.

When slide writing starts, open the artifact panel and show saved, validated slide previews as they become available, with skeletons for pending slides. On reconnect, restore the current stage, job state and saved slides. On failure, show the affected stage and the available recovery action.

Start with a configurable limit of one active deck generation per account. Keep completed slides when a job stops. Allow cancellation and retry of unfinished slides after reconciling any still-running or ambiguous attempt. Use the [configuration version recorded at job start](../03-spec/config-reference.md#rules) for retries of unfinished work.

When an AI provider outage or a reached spend limit prevents new work, pause affected AI actions before reserving credits and show their availability to the customer. Reconcile and settle in-flight work under the billing rules. Keep editing, downloads and sharing available where their dependencies are healthy and the customer's existing permissions allow them.
