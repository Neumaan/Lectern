# 0005 — Comments over SSE

- **Context:** Guests comment on shared artifacts. Multi-user editing is out of scope and no third process is available.
- **Decision:** Deliver comments over Server-Sent Events from the main application, with polling as a fallback when a network buffers the stream.
- **Consequences:** The target is for comments to appear within about a second. SSE and polling use the main application. Transport and poll interval are configuration.
- **Alternatives:** A CRDT service was rejected because it needs another process. Refresh-only updates were rejected because comments would feel stale.
- **Status:** accepted
- **Grade:** C
- **Evidence:** [D-012](../../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-012--comments-over-sse-with-polling-fallback)
