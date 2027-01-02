# 13. Rebuild the site when search details change

Status: ready-for-human

**What to build** — A published change to titles or descriptions reaches search engines without a developer.

**Blocked by** — [11 Publish marketing content as settings](11-marketing-settings.md)

[Decisions](../decisions.md#round-3-publishing-and-operations) Q49–Q50 · [Decisions](../decisions.md#round-4-staff-controls-and-publishing) Q71

- [ ] **Needs a decision and access.** The owner approves how a publication may start a site build, because it needs a deploy credential and may change protected workflow files.
- [ ] Start one rebuild when published search details change. Several quick changes end in one build with the latest settings.
- [ ] If the build fails, keep the last good site and live settings, notify staff and offer a retry.
- [ ] Test success, failure and retry against a fake build service.

## Comments
