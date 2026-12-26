import { tenantIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { allocateObjectKey, isDurableObjectClass } from "../index.ts";

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000301");

test("public @acme/storage entry exposes key generation", () => {
  expect(isDurableObjectClass("private-original")).toBe(true);
  expect(isDurableObjectClass("temporary-processing")).toBe(false);
  expect(allocateObjectKey(tenantA, "export", () => "opaque-key-1")).toBe(`${tenantA}/export/opaque-key-1`);
});
