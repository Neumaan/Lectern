# D-011 — Main app and converter are separate processes

- **Grade:** C — confirmed in grilling rounds 2 and 4
- **Evidence:** `00-grilling-decision-log.md` §4 and §9
- **Status:** accepted

## Decision

There are two processes: the main application with its own 512 MB limit, and the converter with its own 512 MB limit. This documentation specifies the main application. No collaboration service is added.

## Consequences

The runtime limit is configurable so it can be raised later. Features that require a third process stay outside the scope. Hosted analytics and Cloudflare-hosted Astro and Vite frontends carry no application-process memory.
