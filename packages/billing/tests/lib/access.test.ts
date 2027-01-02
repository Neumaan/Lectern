import { expect, test } from "vitest";
import {
  addUtcMonths,
  creditMonthEnd,
  creditMonthIndex,
  creditMonthKey,
  evaluateSubscriptionState,
} from "../../index.ts";

test("clamps credit months across 29th, 30th, 31st and leap years", () => {
  const jan31 = new Date("2027-01-31T10:00:00.000Z");
  expect(addUtcMonths(jan31, 1).toISOString()).toBe("2027-02-28T10:00:00.000Z");
  expect(addUtcMonths(jan31, 2).toISOString()).toBe("2027-03-31T10:00:00.000Z");
  expect(addUtcMonths(jan31, 3).toISOString()).toBe("2027-04-30T10:00:00.000Z");
  const leap = new Date("2028-01-31T10:00:00.000Z");
  expect(addUtcMonths(leap, 1).toISOString()).toBe("2028-02-29T10:00:00.000Z");
  expect(creditMonthKey(jan31)).toBe("2027-01-31");
  expect(creditMonthEnd(jan31, 0, new Date("2027-02-15T10:00:00.000Z")).toISOString()).toBe(
    "2027-02-15T10:00:00.000Z",
  );
  expect(creditMonthEnd(jan31, 0, new Date("2028-01-31T10:00:00.000Z")).toISOString()).toBe(
    "2027-02-28T10:00:00.000Z",
  );
});

test("finds the current credit month index across month-end anchors and rejects out-of-range dates", () => {
  const anchor = new Date("2027-01-29T08:00:00.000Z");
  expect(creditMonthIndex(anchor, 12, new Date("2027-01-29T07:59:59.999Z"))).toBeUndefined();
  expect(creditMonthIndex(anchor, 12, anchor)).toBe(0);
  expect(creditMonthIndex(anchor, 12, new Date("2027-02-27T23:59:59.999Z"))).toBe(0);
  expect(creditMonthIndex(anchor, 12, new Date("2027-02-28T08:00:00.000Z"))).toBe(1);
  expect(creditMonthIndex(anchor, 12, new Date("2027-03-29T08:00:00.000Z"))).toBe(2);
  expect(creditMonthIndex(anchor, 12, new Date("2027-12-29T08:00:00.000Z"))).toBe(11);
  expect(creditMonthIndex(anchor, 12, new Date("2028-01-29T08:00:00.000Z"))).toBeUndefined();
  const leapAnchor = new Date("2028-01-30T08:00:00.000Z");
  expect(creditMonthIndex(leapAnchor, 12, new Date("2028-02-28T08:00:00.000Z"))).toBe(0);
  expect(creditMonthIndex(leapAnchor, 12, new Date("2028-02-29T08:00:00.000Z"))).toBe(1);
});

const periodEnd = new Date("2027-02-10T09:00:00.000Z");
const graceEnd = new Date("2027-02-17T09:00:00.000Z");
const baseFacts = {
  dodoStatus: "active",
  cancelAtPeriodEnd: false,
  periodEnd,
  endedAt: null,
  latestPaymentReversed: false,
  latestRenewalFailed: false,
};

test("computes active, confirming grace, failed grace and ended boundaries to the second", () => {
  const beforeEnd = new Date("2027-02-10T08:59:59.000Z");
  const atEnd = periodEnd;
  const beforeGraceEnd = new Date("2027-02-17T08:59:59.000Z");
  expect(evaluateSubscriptionState(baseFacts, { graceDays: 7, now: beforeEnd })).toMatchObject({
    state: "active",
    paidAccess: true,
    entitlement: "active",
    renewalStatus: "ok",
  });
  expect(evaluateSubscriptionState(baseFacts, { graceDays: 7, now: atEnd })).toMatchObject({
    state: "grace",
    paidAccess: true,
    renewalStatus: "confirming",
    graceEndsAt: graceEnd,
  });
  const failed = { ...baseFacts, latestRenewalFailed: true };
  expect(evaluateSubscriptionState(failed, { graceDays: 7, now: beforeGraceEnd })).toMatchObject({
    state: "grace",
    paidAccess: true,
    renewalStatus: "failed",
    graceEndsAt: graceEnd,
  });
  expect(evaluateSubscriptionState(failed, { graceDays: 7, now: graceEnd })).toMatchObject({
    state: "ended",
    paidAccess: false,
    entitlement: "expired",
    renewalStatus: "failed",
  });
});

test("cancelled and reversed subscriptions end paid access without grace", () => {
  const ending = { ...baseFacts, cancelAtPeriodEnd: true };
  expect(
    evaluateSubscriptionState(ending, { graceDays: 7, now: new Date("2027-02-10T08:59:59.000Z") }),
  ).toMatchObject({ state: "ending", paidAccess: true, renewalStatus: "cancelled" });
  expect(evaluateSubscriptionState(ending, { graceDays: 7, now: periodEnd })).toMatchObject({
    state: "ended",
    paidAccess: false,
    entitlement: "expired",
  });
  const reversed = { ...baseFacts, latestPaymentReversed: true };
  expect(
    evaluateSubscriptionState(reversed, { graceDays: 7, now: new Date("2027-02-01T00:00:00.000Z") }),
  ).toMatchObject({ state: "ended", paidAccess: false, entitlement: "expired" });
  expect(evaluateSubscriptionState(baseFacts, { graceDays: 0, now: periodEnd })).toMatchObject({
    state: "ended",
    paidAccess: false,
  });
});
