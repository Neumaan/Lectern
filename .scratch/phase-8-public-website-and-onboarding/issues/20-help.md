# 20. Search help and read related guides

Status: ready-for-agent

**What to build** — A visitor or customer finds an answer in help without contacting support.

**Blocked by** — None — can start immediately

[Decisions](../decisions.md#public-content) Q12, Q26 · [Decisions](../decisions.md#round-3-publishing-and-operations) Q53 · [Skills](../marketing-site-spec.md#skills-to-read-first)

- [ ] Give the help center full-text search, categories and related guides, using what Starlight already provides.
- [ ] Write short guides only for what works now: sign-in, plans, credits, payment problems and cancelling. Later phases add their own.
- [ ] Build `/contact` with the support address from settings, help links and what to include in a report. No form.
- [ ] Search, categories and guides work by keyboard and on a phone.

## Comments

2027-01-02. This slice enables Starlight's full-text search and adds the sign-in guide. Browser tests cover opening the guide by keyboard at 360px and the desktop search button's accessible name. Categories, billing guides, and the contact page remain open.

2027-01-02 (`feat/phase8-complete`): Added non-overlapping slice (leaving PR #59's `help-search.*`, `help/sign-in.md`, and `help.mdx` untouched): guides `plans.md`, `credits.md`, `payments.md`, `cancelling.md` under `apps/site/src/content/docs/help/`, plus `/contact` (`apps/site/src/routes/contact.astro`, `contact.ts`) with validated optional support email (no fake `mailto:`), categorized help links, report checklist, and NO form. Review fixes on `feat/phase8-complete` wired `SUPPORT_EMAIL` and completed secondary page SEO metadata. Verified with `contact.test.ts` and real-stack Playwright E2E (`public-pages.e2e.ts`). Leaving `ready-for-agent` until parallel PR #59 merges and help categories land.
