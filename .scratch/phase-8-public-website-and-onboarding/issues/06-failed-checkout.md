# 06. Recover from a failed or abandoned checkout

Status: ready-for-agent

**What to build** — An owner whose payment failed, or who left checkout, can finish buying.

**Blocked by** — [05 Follow a pending payment to its result](05-pending-payment.md)

[Decisions](../decisions.md#round-3-pricing-and-checkout-recovery) Q42–Q43

- [ ] A confirmed failure shows the verified reason when there is one, with **Try again**, **Change plan** and **Contact support**.
- [ ] A returning owner sees **Continue checkout** only after the saved session is confirmed as open with Dodo.
- [ ] An expired session with no payment starts a new checkout at current terms and shows any price change first.
- [ ] Two tabs or a double click never create two paid subscriptions. Test it on the fake Dodo server.

## Comments
