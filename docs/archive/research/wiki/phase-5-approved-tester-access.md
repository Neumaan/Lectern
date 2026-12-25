# Phase 5 approved tester access

On 2026-12-25, the ticket 07 implementation used Clerk's ban and unban operations for approval removal and reapproval. Clerk documents that banning revokes active sessions and prevents sign-in. The workspace checks the provider's session state on every private request. [Operator procedure](../../../testing.md#remove-or-reapprove-a-tester) · [Clerk ban contract](https://clerk.com/docs/reference/backend/user/ban-user)

On 2026-12-25, ticket 07 added a fixed Google callback on the workspace origin. The browser adapter completes an existing Clerk sign-in attempt and uses the same session handoff as email codes. The staging rehearsal is the recorded venue for verifying the live provider behavior. [Ticket 07](../../../../.scratch/phase-5-environments-ci-and-staging/issues/07-google-and-removal.md) · [Live staging proof](../../../../.scratch/phase-5-environments-ci-and-staging/issues/15-live-proof.md)
