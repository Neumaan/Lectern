# D-022 — Internal API contract and HTTP boundary

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §13; techstack research set
- **Status:** accepted

## Decision

The main service uses Fastify with oRPC and Zod. One typed contract in `@acme/api-contract` produces client types and the internal OpenAPI document. Outbound HTTP goes through a `safeFetch` wrapper using `ky` with an eight-second timeout and retries on GET only. A separate SSRF-hardened fetcher handles user-supplied URLs. Webhook routes use a raw-body parser only on that route and verify signatures over the raw bytes.

## Consequences

No hand-written API client types, no direct `fetch` or `axios` in business code, and no outbound call without a timeout. REST endpoints are generated from the same contract rather than maintained separately.
