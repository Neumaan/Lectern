# 04. Show Open workspace to signed-in customers

Status: ready-for-agent

**What to build** — A signed-in customer sees **Open workspace** on the public site in place of **Sign in** and **Get started**.

**Blocked by** — None — can start immediately

[Decisions](../decisions.md#round-3-navigation-and-visual-direction) Q33 · [Decisions](../decisions.md#round-4-account-and-creation) Q65 · [Decisions](../decisions.md#round-5-decisions)

- [ ] Add a workspace endpoint that answers only whether the **Workspace session** is valid. Allow the public site origin only and send `no-store`.
- [ ] A test fails if the answer contains anything besides that one value.
- [ ] The public page renders without waiting. If the check fails or is slow, keep **Sign in** and **Get started**.
- [ ] Browser test: sign in, open the public site, see **Open workspace**, sign out and see the change after a reload.

## Comments
