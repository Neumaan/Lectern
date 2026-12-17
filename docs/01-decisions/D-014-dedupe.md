# D-014 — Exact duplicates removed by hash

- **Grade:** A — verified by SHA-256 comparison and a post-deletion check
- **Evidence:** `00-grilling-decision-log.md` §8.1
- **Status:** accepted

## Decision

Files with identical SHA-256 hashes were deduplicated. Fourteen duplicate files were removed; one canonical copy of each content was kept. A backup of the kept text files is outside the repository at `C:\Users\Iamha\AppData\Local\Temp\opencode\slides-canonical-backup.zip`.

## Consequences

No duplicate hash groups remain among the research files. Original file names are preserved for the surviving copies.
