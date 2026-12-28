# 26. Limit the guest share route

Status: needs-info

**What to build** — The guest share route is limited to the configured requests per client address. This waits for the owner's answer to Q38 on where the limit runs.

**Blocked by** — [24 Add the rate-limit adapter](24-add-rate-limit-adapter.md)

[Phase 6 · Rate limiting](../spec.md#rate-limiting) · [Round 2](../decisions.md#round-2-decisions) Q33 · [Q38](../decisions.md#open-questions)

- [ ] Implement the limit where Q38 decides, with its setting and channel in `@acme/config`.
- [ ] A refused guest gets the generic refusal and learns nothing about the artifact.

## Comments
