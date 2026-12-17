# D-021 — Main process hosting

- **Grade:** C — confirmed in the techstack grilling round
- **Evidence:** `00-grilling-decision-log.md` §13; D-011; D-016
- **Status:** accepted

## Decision

The main application is one Node.js 26 LTS service on Render with a 512 MB allocation, separate from the converter's 512 MB allocation. Static frontends and object storage are on Cloudflare. The app deployment uses those two process allocations. The existing converter's internal dependencies are documented separately in D-016.

The routine Render liveness ping is process-only and must leave Neon idle. Probe endpoint, cadence, workspace budget and the launch hosting plan are operational decisions. Any manual database readiness diagnostic is separate from the periodic ping.

## Consequences

The two-process rule in D-011 is preserved. Long-running work runs inside the main process (D-026). Azure Container Apps is not adopted.
