# D-012 — Comments over SSE with polling fallback

- **Grade:** C — confirmed in grilling rounds 4 and 5
- **Evidence:** `00-grilling-decision-log.md` §9
- **Status:** accepted

## Decision

Comments are delivered over Server-Sent Events from the main application. Polling is the fallback when a network buffers the stream. No new service or dependency is introduced for the comments transport itself. Upstash Redis was accepted later for rate limits, job progress and view counters in D-026; it is not part of the comments transport.

## Consequences

The target is for comments to appear within about a second. The transport and poll interval are configuration values. [Guest commenting rules](../03-spec/sharing-comments.md#comments)
