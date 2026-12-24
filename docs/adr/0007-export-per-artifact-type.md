# 0007 — Exports per artifact type

- **Context:** Each artifact type needs its own export set. Exports must reflect edits to one canonical source.
- **Decision:** Declare exporters in configuration: an id, target artifact types, a runner, a MIME type and an option schema. The graded matrix is recorded in D-008.
- **Consequences:** Adding an export is a configuration edit. PDF is an exporter, not an artifact. Google Slides export is outside scope.
- **Alternatives:** A single universal exporter was rejected because the formats have different structures. Generating each export from a separate copy was rejected because edits would drift.
- **Status:** accepted
- **Grade:** C
- **Evidence:** [D-008](../../.scratch/phase-13-exports-publishing-and-comments/decisions.md#d-008--export-matrix-per-artifact-type)
