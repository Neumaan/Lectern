# 17. Move through slides with thumbnails

Status: ready-for-agent

**What to build** — A person can swipe, scroll or use the keyboard to move through a set of slides, and a thumbnail strip stays in step with the main view.

**Blocked by** — [11 Load UI SDK and slide sections open](11-ui-sdk-foundation-and-kept-fixes.md)

[Spec](../ui-sdk-migration-spec.md) · [Implementation decisions](../ui-sdk-migration-spec.md#implementation-decisions) · [Testing decisions](../ui-sdk-migration-spec.md#testing-decisions)

- [ ] All Carousel exports, including `useCarousel`, run on UI SDK and keep their names and published labels. Any part that cannot be kept is recorded under Comments with the reason.
- [ ] The main view and a thumbnail strip share the current page through one controller.
- [ ] Free scrolling and several slides per page work.
- [ ] Horizontal, vertical and right-to-left arrow keys move in the expected direction.
- [ ] `embla-carousel-react` is gone from the package and the lockfile.

## Comments
