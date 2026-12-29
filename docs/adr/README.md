# Architecture decision records

Each ADR records one architectural choice and why it was made. Every ADR cites graded decisions and carries a grade.

| ADR                                              | Title                                                             | Grade |
| ------------------------------------------------ | ----------------------------------------------------------------- | ----- |
| [0001](0001-record-architecture-decisions.md)    | Record architecture decisions                                     | C     |
| [0002](0002-config-driven-runtime.md)            | Config-driven runtime                                             | C     |
| [0003](0003-browser-first-rendering.md)          | Browser-first rendering with converter fallback                   | C + A |
| [0004](0004-main-process-memory-boundary.md)     | Main process memory boundary                                      | C     |
| [0005](0005-comments-over-sse.md)                | Comments over SSE                                                 | C     |
| [0006](0006-import-boundary.md)                  | Import boundary                                                   | C     |
| [0007](0007-export-per-artifact-type.md)         | Exports per artifact type                                         | C     |
| [0008](0008-evidence-and-grading.md)             | Evidence and grading                                              | C     |
| [0009](0009-technology-stack.md)                 | Technology stack and runtime boundaries                           | C     |
| [0010](0010-public-settings-without-postgres.md) | Deliver public settings without waking Postgres                   | C     |
| [0011](0011-config-contract-ownership.md)        | One owner and one channel per setting                             | C     |
| [0012](0012-cloudflare-deploy-config.md)         | Generated `wrangler.jsonc` is the Cloudflare deploy configuration | C     |
| [0013](0013-billing-syncs-current-state.md)      | Billing syncs Dodo's current state instead of replaying events    | C     |

Format: Context → Decision → Consequences → Alternatives → Status → Grade → Evidence.
