# D-020 — Frontend frameworks

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §§13, 24, 27; D-015; techstack research set
- **Status:** accepted

## Decision

Astro with Starlight serves marketing and documentation. Astro also serves the public share viewer at the Cloudflare edge. Vite plus React serves the chat, artifact panel, editor and dashboard. Both frontends use static assets on Cloudflare, with request-time execution for the viewer within the platform's CPU limit. [Page map](../03-spec/page-map.md)

Use A2UI in chat for AI-led clarification and to resolve conflicting brand kit and template locks before generation. The frontend renders questions using its supported component catalog and sends structured answers to the agent. The agent uses the request and answers to build the final outline. The canonical artifact model owns saved content and revisions. [Creation spec](../03-spec/product.md#creating-a-deck) · [A2UI protocol](https://a2ui.org/concepts/actions-and-functions/)

## Consequences

Frontends are not a separate service and do not hold a database connection. The editor is never indexed. Next.js, React Router data mode and a native mobile app are not in v1.
