import { expect, test } from "vitest";
import { artifactIdSchema, orgIdSchema } from "../../index.ts";

test("rejects uppercase non-UUIDv7 strings", () => {
  expect(artifactIdSchema.safeParse("not-valid").success).toBe(false);
  expect(orgIdSchema.safeParse("550e8400-e29b-41d4-a716-446655440000").success).toBe(false);
});
