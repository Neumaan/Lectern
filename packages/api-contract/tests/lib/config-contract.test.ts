import { defaultProductSettings } from "@acme/config";
import { expect, test } from "vitest";
import {
  configPublishRequestSchema,
  configRepairDeliveryRequestSchema,
  configReviewRequestSchema,
  configRollbackRequestSchema,
  operatorConfigContract,
} from "../../index.ts";

test("validates operator config command schemas strictly", () => {
  expect(
    configPublishRequestSchema.safeParse({
      expectedVersion: 0,
      idempotencyKey: "k-1",
      settings: defaultProductSettings,
    }).success,
  ).toBe(true);
  expect(
    configPublishRequestSchema.safeParse({
      expectedVersion: -1,
      idempotencyKey: "k-1",
      settings: defaultProductSettings,
      extra: true,
    }).success,
  ).toBe(false);
  expect(
    configRollbackRequestSchema.safeParse({
      expectedVersion: 2,
      sourceVersion: 1,
      idempotencyKey: "rb-1",
      reason: "Revert regression",
    }).success,
  ).toBe(true);
  expect(configReviewRequestSchema.safeParse({ settings: defaultProductSettings }).success).toBe(true);
  expect(configRepairDeliveryRequestSchema.safeParse({}).success).toBe(true);
  expect(Object.keys(operatorConfigContract.config).sort()).toEqual([
    "history",
    "publish",
    "repairDelivery",
    "review",
    "rollback",
  ]);
});
