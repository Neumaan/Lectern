# 11. Load UI SDK and slide sections open

Status: ready-for-agent

**What to build** — UI SDK is ready to use inside the shared kit, sections slide open and closed, and a progress bar with no known end no longer looks finished.

**Blocked by** — None

[Spec](../ui-sdk-migration-spec.md) · [Implementation decisions](../ui-sdk-migration-spec.md#implementation-decisions) · [Testing decisions](../ui-sdk-migration-spec.md#testing-decisions)

- [x] Both UI SDK packages are pinned to `0.1.0-beta.26` in `@acme/ui`, and no other package depends on them.
- [x] The kit publishes one stylesheet that loads UI SDK's cascade layer. The workspace and Storybook import it before Tailwind. The optional default theme is not loaded.
- [x] Collapsible runs on UI SDK. It animates its height, unmounts when closed, and passes through `hiddenUntilFound`, `keepMounted` and `onOpenChangeComplete`.
- [x] Accordion animates its height.
- [x] Progress with no value shows a partial, pulsing bar.

## Comments

The bar pulses in place instead of moving along the track. That is enough to look unfinished, which is what the spec asks for.

Accordion padding sits on an inner element. On the panel itself it did not shrink with the height, so the content jumped 12 pixels.
