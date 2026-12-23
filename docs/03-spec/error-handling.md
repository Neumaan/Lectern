# Error handling and recovery

Phase 2 implements the shared rules below and proves them through the workspace settings request. [Spec 20](spec-plan.md#spec-20-internal-api-events-and-provider-contracts) owns the API contract, [Spec 15](spec-plan.md#spec-15-design-system-and-accessibility) owns how errors appear in the interface, and [Spec 10](spec-plan.md#spec-10-ai-workflow-and-job-recovery) owns durable job recovery. Feature specs define their own error cases, English copy, and recovery actions as they add workflows.

## Public errors

- Build public errors from an explicit allowlist. An API response contains a stable code, a safe English message, and the Fastify request ID. Validation errors may include approved public field paths and actionable English guidance. Use stable codes for client behavior.
- Describe what the user can do next. For an invalid field, explain how to correct it. For a temporary workspace failure, show “We couldn’t load your workspace settings. Try again.” Offer a manual **Retry** and show the request ID as a reference when the API supplied one. Use approved fallback copy for network failures, unrecognized responses, and unexpected server failures.
- Keep stack traces, raw exception messages, configuration values, provider responses, and database details out of public responses and UI. Apply the same rule to errors raised before a procedure runs. The browser selects approved copy and treats error text from unrecognized responses as untrusted.
- Keep diagnostics server-side. Log the stable code, request ID, and approved diagnostic fields through `@acme/logger`. Exclude credentials, customer data, and raw inputs. Missing or invalid required configuration stops startup and reports the failing field and constraint to the operator.

## Retry policy

- `@acme/http` may automatically retry eligible outbound GET requests up to four times after the initial attempt. Retry only transient failures, such as a connection interruption, rate limiting, or a temporary upstream outage. Stop on cancellation, a permanent failure, or expiry of the request deadline.
- Keep all attempts and delays within the existing eight-second outbound budget. Use backoff with jitter. When the upstream provides a valid `Retry-After`, wait at least that long or stop if it does not fit the remaining budget. Return the mapped failure when retries end.
- The workspace offers manual retry for a temporary failure loading its settings. Keep automatic retries at one layer per operation so attempts do not multiply. Writes, payments, and generation jobs follow their workflow’s idempotency, reconciliation, and recovery rules.

## Phase 2 acceptance

- Exercise the real Fastify/oRPC stack with malformed input and an unexpected failure. Assert the exact public fields and safe English copy. Confirm that sensitive input and exception text stay out of responses and logs, and that the public request ID matches the structured log.
- Exercise the workspace recovery state and verify that **Retry** can load settings after a transient failure with Postgres absent. Cover the approved fallback when the API gives no usable response.
- Exercise outbound HTTP against a local server. Verify recovery after a transient failure, at most five total attempts, no replay on permanent failures or writes, and cancellation and deadline enforcement. Control the clock and jitter in policy tests so timings are deterministic.
