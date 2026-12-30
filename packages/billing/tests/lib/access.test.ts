import { expect, test } from "vitest";
import { addUtcMonths, creditMonthEnd, creditMonthIndex, creditMonthKey } from "../../index.ts";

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
