# 0004 — Main process memory boundary

- **Context:** The main application has 512 MB of RAM. The converter has its own separate 512 MB allocation. No third service is available.
- **Decision:** Keep the main application inside its own memory boundary. Do not add a collaboration service. Keep the limit configurable so it can be raised later.
- **Consequences:** Features needing another process stay outside scope. Server-side rendering stays out of the main application.
- **Alternatives:** A separate real-time collaboration service was rejected because it needs a third process. Sharing one memory pool was rejected because the two processes have separate allocations.
- **Status:** accepted
- **Grade:** C
- **Evidence:** [D-011](../../.scratch/phase-5-environments-ci-and-staging/decisions.md#d-011--main-app-and-converter-are-separate-processes)
