# 09. Keep tenant objects private in R2

Status: ready-for-agent

**What to build** — A tenant can access permitted objects while another tenant and the settings reader remain isolated.

**Blocked by** — [01 Start the stack with isolated settings](01-isolate-environments.md)

[Phase 5 · Data and process behavior](../spec.md#data-and-process-behavior) · [Decisions](../decisions.md)

- [ ] Exercise the existing public storage contract against approved fixtures and isolated bindings. Verify private write, readback, replacement, expiry and deletion with deterministic keys and clocks.
- [ ] Check unauthorized callers receive no signed access and settings credentials cannot address tenant objects. Keep signed URLs out of logs.
- [ ] Prove cleanup after both success and failure. Provide a repeatable staging exercise with synthetic objects and bounded calls.

## Comments
