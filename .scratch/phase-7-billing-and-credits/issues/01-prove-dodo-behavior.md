# 01. Prove Dodo's unclear behavior in test mode

Status: ready-for-human

**What to build** — The project owner and an agent know how Dodo really behaves in the eight cases its docs leave open.

**Blocked by** — None — can start immediately

[Phase 7 · Prove in Dodo test mode first](../spec.md#prove-in-dodo-test-mode-first) · [Decisions](../decisions.md#dodo-account) Q36 · [Decisions](../decisions.md#plans-and-prices) Q25, Q34, Q38 · [Decisions](../decisions.md#payment-problems-and-refunds) Q17, Q37

- [ ] **Needs a Dodo test account.** The owner creates the test business, a test API key, one monthly and one annual product per plan, and one product per pack.
- [ ] Run each of the eight cases once. Use a near-future billing date and the renewal-failure test card where time matters. Disputes need Dodo's [test bank account](https://docs.dodopayments.com/features/transactions/disputes), because no test card opens one.
- [ ] Record the answer, the request used and the events seen for each case under Comments, with no keys, addresses or customer references.
- [ ] Where an answer differs from the spec, update the spec and name the affected tickets before they start. If an annual upgrade cannot charge only the difference, return to the owner with options.

## Comments
