# 22. Prepare the legal pages

Status: done

**What to build** — Terms, privacy and refund pages are ready for the approved text.

**Blocked by** — None — can start immediately

[Decisions](../decisions.md#round-5-decisions) Q84 · [Skills](../marketing-site-spec.md#skills-to-read-first)

- [x] Build `/legal/terms`, `/legal/privacy` and `/legal/refunds` with a version and an effective date.
- [x] Keep each page out of menus, search engines and the sitemap until its text is approved in Phase 14. Show no draft legal text.
- [x] The version shown matches the one recorded at account creation in [Phase 6 Q24](../../phase-6-accounts-and-access/decisions.md#round-2-decisions).

## Comments

2027-01-02. The route slice uses build-time `termsVersion` and displays the unpublished state. Built-stack smoke passed all 11 cases, including axe on all three legal pages and their exclusion from menus and the generated sitemap.

2027-01-02 (`feat/phase8-complete`): Verified `termsVersion` contract alignment across `packages/config/lib/settings.ts:46`, `apps/api/src/account-directory.ts:13-16`, `packages/db/lib/accounts.ts:20-23,64-71`, and `apps/site/src/lib/legal-pages.ts:47-50` with a test in `apps/site/src/lib/legal-pages.test.ts` (all valid `ProductSettings` produce the exact same trimmed version or `null`). Real-stack `legal.e2e.ts` passed. Stryker mutation tests not run.
