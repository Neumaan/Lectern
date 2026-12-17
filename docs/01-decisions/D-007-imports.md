# D-007 — Nine import sources

- **Grade:** C — confirmed in grilling round 1
- **Evidence:** `00-grilling-decision-log.md` §§1, 9, 25–26
- **Status:** accepted

## Decision

The nine import sources from `research/import-export.md` are in scope: topic or prompt, pasted text, PDF, Word file, PowerPoint file, Excel or CSV file, website link, YouTube link, and slide screenshot.

Pasted text can include meeting transcripts. Direct MP3 and MP4 transcription, meeting recording and direct Google Drive, Gamma and Tome import are deferred. Set configurable V1 ceilings of 500 pages per paginated source and 50 slides per deck.

## Consequences

Each import source is a configuration entry naming a handler, accepted MIME types, byte caps and target artifact types. The [import spec](../03-spec/import-export.md#import) maps each source to the planned handler or the route advertised by DocConv. The [converter contract](D-016-converter-contract.md) records verification status.
