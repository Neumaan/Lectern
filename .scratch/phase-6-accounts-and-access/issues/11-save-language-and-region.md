# 11. Save deck language, regional formatting and time zone

Status: ready-for-agent

**What to build** — A customer saves a default deck language and regional formatting that later deck creation reads.

**Blocked by** — [04 Save the app theme from workspace settings](04-save-app-theme.md)

[Phase 6 · Profile and saved preferences](../spec.md#profile-and-saved-preferences) · [Round 1](../decisions.md#round-1-decisions) Q8 · [Round 2](../decisions.md#round-2-decisions) Q20, Q21

- [ ] Add the deck language, a locale tag and an IANA time zone to `app.account_preferences`. Add the offered deck languages and the fallback language (`en-US`) as runtime settings whose schema lists only verified languages. Validate the deck language against the published list on write, not with a `CHECK` constraint. Default the language from the browser when offered, otherwise the fallback, and the locale and time zone from the browser.
- [ ] Add the controls to `/app/settings/preferences`. Show dates and numbers in the chosen format in the workspace.
- [ ] Test the defaults, a saved change across reload, and the rejection of a value outside the configured list.

## Comments
