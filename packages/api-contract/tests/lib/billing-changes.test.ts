import { expect, test } from "vitest";
import { billingContract } from "../../index.ts";

const requestKey = "0199f0c0-0000-4000-8000-000000000001";
const renewalDate = "2027-02-01T00:00:00.000Z";
const previewBase = {
  chargeCents: 2000,
  taxCents: 160,
  totalCents: 2160,
  currency: "USD",
  taxIncluded: false,
  keptCredits: 100,
  totalCreditsAfter: 700,
};
const validPendingChange = {
  kind: "renewal",
  planKey: "starter",
  intervalMonths: 1,
  usdCents: 1500,
  taxIncluded: false,
  monthlyCredits: 300,
  effectiveAt: renewalDate,
  status: "pending",
  droppedOnFailure: false,
};

test("monthly upgrade preview accepts valid ok and refused payloads and rejects invalid shapes", () => {
  const { inputSchema, outputSchema } = billingContract.upgrade.preview["~orpc"];
  const validInput = { planKey: "pro", intervalMonths: 1 };
  const validOk = { status: "ok", ...previewBase, addedCredits: 600, newRenewalDate: renewalDate };
  expect(inputSchema?.safeParse(validInput).success).toBe(true);
  expect(inputSchema?.safeParse({ ...validInput, intervalMonths: 0 }).success).toBe(false);
  expect(inputSchema?.safeParse({ ...validInput, tenantId: "other" }).success).toBe(false);
  expect(outputSchema?.safeParse(validOk).success).toBe(true);
  expect(outputSchema?.safeParse({ status: "refused", reason: "not_upgrade" }).success).toBe(true);
  expect(outputSchema?.safeParse({ ...validOk, addedCredits: 0 }).success).toBe(false);
  expect(outputSchema?.safeParse({ ...validOk, currency: "EUR" }).success).toBe(false);
  expect(outputSchema?.safeParse({ status: "refused", reason: "unknown" }).success).toBe(false);
});

test("monthly upgrade start enforces requestKey UUID and https-only action_required URLs", () => {
  const { inputSchema, outputSchema } = billingContract.upgrade.start["~orpc"];
  const validInput = { requestKey, planKey: "pro", intervalMonths: 1 };
  expect(inputSchema?.safeParse(validInput).success).toBe(true);
  expect(inputSchema?.safeParse({ ...validInput, requestKey: "bad" }).success).toBe(false);
  expect(inputSchema?.safeParse({ ...validInput, usdCents: 100 }).success).toBe(false);
  expect(
    outputSchema?.safeParse({
      status: "ok",
      newRenewalDate: renewalDate,
      addedCredits: 500,
      totalCreditsAfter: 600,
    }).success,
  ).toBe(true);
  expect(
    outputSchema?.safeParse({
      status: "action_required",
      url: "https://checkout.dodopayments.com/confirm/1",
    }).success,
  ).toBe(true);
  expect(
    outputSchema?.safeParse({ status: "action_required", url: "http://checkout.dodopayments.com/confirm/1" })
      .success,
  ).toBe(false);
  expect(outputSchema?.safeParse({ status: "refused", reason: "payment_failed" }).success).toBe(true);
});

test("annual upgrade preview supports zero immediate credits and below_minimum outcome", () => {
  const { outputSchema } = billingContract.upgrade.previewAnnual["~orpc"];
  const validOk = {
    status: "ok",
    ...previewBase,
    addedCredits: 0,
    nextMonthCredits: 900,
    renewalDate,
  };
  const belowMin = {
    status: "below_minimum",
    offerAtRenewal: true,
    renewalDate,
    keptCredits: 50,
    nextMonthCredits: 900,
  };
  expect(outputSchema?.safeParse(validOk).success).toBe(true);
  expect(outputSchema?.safeParse(belowMin).success).toBe(true);
  expect(outputSchema?.safeParse({ ...belowMin, offerAtRenewal: false }).success).toBe(false);
  expect(outputSchema?.safeParse({ ...validOk, nextMonthCredits: 0 }).success).toBe(false);
  expect(outputSchema?.safeParse({ status: "refused", reason: "in_grace" }).success).toBe(true);
});

test("annual upgrade start validates ok, action_required, and refused outputs", () => {
  const { inputSchema, outputSchema } = billingContract.upgrade.startAnnual["~orpc"];
  expect(inputSchema?.safeParse({ requestKey, planKey: "pro", intervalMonths: 12 }).success).toBe(true);
  expect(
    outputSchema?.safeParse({
      status: "ok",
      renewalDate,
      addedCredits: 0,
      totalCreditsAfter: 250,
      nextMonthCredits: 900,
    }).success,
  ).toBe(true);
  expect(outputSchema?.safeParse({ status: "refused", reason: "sales_closed" }).success).toBe(true);
  expect(
    outputSchema?.safeParse({
      status: "ok",
      renewalDate,
      addedCredits: -1,
      totalCreditsAfter: 250,
      nextMonthCredits: 900,
    }).success,
  ).toBe(false);
});

test("renewal change schedule validates pending change payloads and strict keys", () => {
  const { inputSchema: scheduleIn, outputSchema: scheduleOut } = billingContract.renewalChange.schedule["~orpc"];
  expect(scheduleIn?.safeParse({ requestKey, planKey: "starter", intervalMonths: 1 }).success).toBe(true);
  expect(scheduleOut?.safeParse({ status: "ok", pending: validPendingChange }).success).toBe(true);
  expect(
    scheduleOut?.safeParse({
      status: "ok",
      pending: { ...validPendingChange, kind: "price_change", status: "failed", droppedOnFailure: true },
    }).success,
  ).toBe(true);
  expect(
    scheduleOut?.safeParse({ status: "ok", pending: { ...validPendingChange, dodoProductId: "pdt_1" } }).success,
  ).toBe(false);
  expect(scheduleOut?.safeParse({ status: "refused", reason: "same_plan" }).success).toBe(true);
  expect(scheduleOut?.safeParse({ status: "refused", reason: "sales_closed" }).success).toBe(false);
});

test("renewal change remove validates requestKey and output status", () => {
  const { inputSchema: removeIn, outputSchema: removeOut } = billingContract.renewalChange.remove["~orpc"];
  expect(removeIn?.safeParse({ requestKey }).success).toBe(true);
  expect(removeIn?.safeParse({ requestKey, extra: true }).success).toBe(false);
  expect(removeOut?.safeParse({ status: "ok", removed: true }).success).toBe(true);
  expect(removeOut?.safeParse({ status: "refused", reason: "unavailable" }).success).toBe(true);
  expect(removeOut?.safeParse({ status: "refused", reason: "ended" }).success).toBe(false);
});

test("overview accepts optional pendingChange and rejects unknown fields inside it", () => {
  const { outputSchema } = billingContract.overview["~orpc"];
  const base = { salesOpen: true, plans: [], packs: [] };
  expect(outputSchema?.safeParse({ ...base, pendingChange: validPendingChange }).success).toBe(true);
  expect(
    outputSchema?.safeParse({ ...base, pendingChange: { ...validPendingChange, effectiveAt: "not-a-date" } })
      .success,
  ).toBe(false);
  expect(
    outputSchema?.safeParse({ ...base, pendingChange: { ...validPendingChange, internalId: "x" } }).success,
  ).toBe(false);
});
