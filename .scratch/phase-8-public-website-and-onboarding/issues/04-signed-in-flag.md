# 04. Show Open workspace to signed-in customers

Status: done

**What to build** — A signed-in customer sees **Open workspace** on the public site in place of **Sign in** and **Get started**.

**Blocked by** — None — can start immediately

[Decisions](../decisions.md#round-3-navigation-and-visual-direction) Q33 · [Decisions](../decisions.md#round-4-account-and-creation) Q65 · [Decisions](../decisions.md#round-5-decisions)

- [x] Add a workspace endpoint that answers only whether the **Workspace session** is valid. Allow the public site origin only and send `no-store`.
- [x] A test fails if the answer contains anything besides that one value.
- [x] The public page renders without waiting. If the check fails or is slow, keep **Sign in** and **Get started**.
- [x] Browser test: sign in, open the public site, see **Open workspace**, sign out and see the change after a reload.

## Comments

- Browser tests verified sign-in, provider unavailability, and sign-out followed by reload. The help page still offered sign-in and signup with JavaScript disabled.
- The endpoint tests verified the boolean response, configured-origin access, `no-store`, and no session renewal during a status check.
- `pnpm check:changed origin/stage` passed at `fdff8be6` with 2,007 tests in 603 seconds. The earlier run reached the test-step deadline while the full suite ran alongside it. The passing run used the default workers and ran alone.
