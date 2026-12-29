import { expect, test } from "vitest";
import { AUDIT_REASON_MAX_LENGTH, auditReasonSchema, configIdempotencyKeySchema } from "../../index.ts";

test("trims a reason and refuses an empty or over-long one", () => {
  expect(AUDIT_REASON_MAX_LENGTH).toBe(500);
  expect(auditReasonSchema.parse("  Rename the app  ")).toBe("Rename the app");
  expect(auditReasonSchema.safeParse("x".repeat(500)).success).toBe(true);
  expect(auditReasonSchema.safeParse("x".repeat(501)).success).toBe(false);
  expect(auditReasonSchema.safeParse("   ").success).toBe(false);
});

test("refuses an empty or over-long idempotency key", () => {
  expect(configIdempotencyKeySchema.parse(" key-1 ")).toBe("key-1");
  expect(configIdempotencyKeySchema.safeParse("k".repeat(128)).success).toBe(true);
  expect(configIdempotencyKeySchema.safeParse("k".repeat(129)).success).toBe(false);
  expect(configIdempotencyKeySchema.safeParse("").success).toBe(false);
});
