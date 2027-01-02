# 21. Publish the changelog

Status: done

**What to build** — A customer can see what changed in Lectern, newest first.

**Blocked by** — None — can start immediately

[Decisions](../decisions.md#public-content) Q27 · [Skills](../marketing-site-spec.md#skills-to-read-first)

- [x] Build `/changelog` from reviewed, version-controlled entries marked as a feature, an improvement or a fix.
- [x] An entry without a date, type and summary fails the build. Hide the link while there are no entries.

## Comments

2027-01-02. The production build validates the version-controlled entries and sorts them newest first. Vitest covers valid and invalid entries. Built-stack Playwright smoke covers the empty state, its exclusion from navigation and the sitemap, and accessibility at 360px.
