# D-031 — Observability, email and LLM telemetry

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §13 and §19; D-015
- **Status:** accepted

## Decision

Transactional email uses the [Brevo HTTP API](https://developers.brevo.com/reference/send-transac-email) at `POST /v3/smtp/email`. Errors go to Sentry and product analytics to hosted PostHog.

Langfuse remains optional. When enabled at launch, use the [Langfuse Cloud Hobby plan](https://langfuse.com/pricing). The Slides server forwards selected Mastra spans over HTTPS with a configured endpoint and server-side project credentials. Use a compatible [Mastra exporter](https://mastra.ai/docs/observability/overview) or [Langfuse OTLP/HTTP endpoint](https://langfuse.com/faq/all/opentelemetry-logs-metrics-span-links). Measure trace units per run before setting production sampling.

## Consequences

Configure sampling, bounded buffering and timeouts so a telemetry outage does not block generation. Export timing, status and usage metadata by default. Raw prompts, uploaded content and generated text require a separately configured redaction policy. D-025 keeps the authoritative billing ledger in Postgres. The Langfuse server and its storage run outside the Slides and converter processes. Instrumentation and trace buffering in the Slides process still need measurement.
