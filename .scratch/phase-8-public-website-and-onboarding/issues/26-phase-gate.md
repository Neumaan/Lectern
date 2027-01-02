# 26. Verify and record Phase 8 acceptance

Status: ready-for-agent

**What to build** — The release owner can decide whether one exact candidate completes Phase 8.

**Blocked by** — [25 Verify the journey on staging](25-verify-staging.md)

[Phase 8 · Acceptance checks](../spec.md#phase-8-acceptance-checks)

- [ ] Match every acceptance check to evidence from the final revision. Rerun what a later change affects.
- [ ] Attach full local Stryker and diff coverage for the revision and base. Record missing evidence as missing.
- [x] List what later phases still own: real templates and examples, slide ranges, legal text and the status page.
- [ ] Update the roadmap only after the gate passes.

## Comments

2027-01-02. PR #61 has a passing built-stack Lighthouse run on `bae4c2eb` across all 11 configured routes. After reviewing and updating the baselines, all 43 screenshot comparisons passed on Windows and all 43 passed on Ubuntu 24.04 with pinned Playwright Chromium. Phase 8 remains open because the signup-to-creation journey still depends on Phase 7 billing, and ticket 25 has no staging acceptance evidence. Stryker was deferred by the owner. The full gate still needs revision and base diff-coverage evidence. The consolidated PR also exceeds the 400-line size limit.

Later phases own the real template catalog (Phase 10), real exemplar decks and the homepage sample export (see [ticket 27](27-real-sample-deck.md)), measured slide ranges (Phase 11), approved legal text (Phase 14), and the independent status page (Phase 15).
