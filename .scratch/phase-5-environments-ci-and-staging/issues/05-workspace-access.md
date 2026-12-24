# 05. Guard workspace navigation and private requests

Status: ready-for-agent

**What to build** — An approved session opens the workspace while other visitors cannot infer private destinations.

**Blocked by** — [01 Start the stack with isolated settings](01-isolate-environments.md)

[Phase 5 · Browser and API behavior](../spec.md#browser-and-api-behavior) · [Decisions](../decisions.md)

- [ ] Use the shared auth adapter and approved offline Clerk fake. Prove local and CI flows need no provider secret and hosted environments reject the fake.
- [ ] Test initial navigation and refresh for known and unknown private paths before client scripts execute. Signed-out requests redirect only to /sign-in. Authenticated forbidden and missing pages share one generic 404.
- [ ] Exercise the actual private request boundary with valid, missing and invalid sessions. Verify generic 401 or indistinguishable 404 responses as applicable. Keep public bootstrap accessible, enforce exact origins and isolate host cookies.

## Comments
