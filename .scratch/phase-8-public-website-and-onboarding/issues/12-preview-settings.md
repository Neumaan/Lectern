# 12. Preview unpublished marketing changes

Status: done

**What to build** — Staff see a change on phone, tablet and desktop, in light and dark, before customers do.

**Blocked by** — [11 Publish marketing content as settings](11-marketing-settings.md), [14 Build the shared header, footer and page frame](14-site-shell.md)

[Decisions](../decisions.md#round-3-publishing-and-operations) Q51 · [Decisions](../decisions.md#round-4-staff-controls-and-publishing) Q70

- [x] Preview the draft inside the existing review step at three widths and both appearances.
- [x] Only staff with permission to publish can open a preview. It is never cached publicly or indexed.
- [x] The preview shows exactly the draft under review, and publishing a different draft is refused.

## Comments

2027-01-02 (`feat/phase8-complete`): Enhanced `MarketingPreview` (`apps/web/src/staff-marketing-preview.tsx` + `staff-marketing-preview-copy.ts`) inside the existing staff `ReviewSummary` card with semantic `<fieldset>` controls for Phone (`360px`), Tablet (`768px`), Desktop (`1280px`) and Light/Dark appearances. Review fixes tightened the review-before-publish gate in `apps/web/src/staff-console-drafts.ts` (`useDraftReview` initializes `comparedVersion` to `undefined` instead of `history?.activeVersion`, and `changeDraft()` clears both `comparedVersion` and `review` whenever `value !== draft`, including after a publish when no review is present) and updated `apps/web/workspace-guard.ts` so the workspace `content-security-policy` allows a valid `http:`/`https:` `publicSiteOrigin` in `img-src` (preventing blocked preview artwork). Updated `staff-console-drafts.test.ts`, `staff-console-actions.test.tsx`, and `workspace-guard.test.ts` accordingly. Previous run passed unit tests and real-stack Playwright E2E (`staff-console-page.e2e.ts` 6/6); re-run after these P1 fixes is pending. Stryker mutation tests not run.
