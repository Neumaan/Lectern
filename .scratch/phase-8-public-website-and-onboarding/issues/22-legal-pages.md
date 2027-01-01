# 22. Prepare the legal pages

Status: ready-for-agent

**What to build** — Terms, privacy and refund pages are ready for the approved text.

**Blocked by** — None — can start immediately

[Decisions](../decisions.md#round-5-decisions) Q84 · [Skills](../marketing-site-spec.md#skills-to-read-first)

- [x] Build `/legal/terms`, `/legal/privacy` and `/legal/refunds` with a version and an effective date.
- [x] Keep each page out of menus, search engines and the sitemap until its text is approved in Phase 14. Show no draft legal text.
- [ ] The version shown matches the one recorded at account creation in [Phase 6 Q24](../../phase-6-accounts-and-access/decisions.md#round-2-decisions).

## Comments

2027-01-02. The route slice uses build-time `termsVersion` and displays the unpublished state. Built-stack smoke passed all 11 cases, including axe on all three legal pages and their exclusion from menus and the generated sitemap. Verifying the account-creation version against the published runtime version remains open.
