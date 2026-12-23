# D-006 — Role-based links, guest comments, view analytics

- **Grade:** C — confirmed in grilling rounds 2 and 4
- **Evidence:** `00-grilling-decision-log.md` §§4, 9, 25–27
- **Status:** accepted

## Decision

V1 supports one active share grant per artifact. The owner explicitly publishes a saved revision and can disable its share link. Updates are manual by default. The owner may enable Live updates to publish saved edits after a short delay. The grant carries a view or comment role and can have password protection, an expiry and optional guest downloads. The owner can enable aggregate view analytics on the grant. Per-slide drop-off and individual viewer tracking are deferred. [Publishing](../03-spec/sharing-comments.md#publishing)

## Consequences

Guest permissions apply to the published revision. A Slides publication includes all slides. Guest commenting uses a display name through a comment grant. Editing is an owner capability. [Publishing and guest access rules](../03-spec/sharing-comments.md)
