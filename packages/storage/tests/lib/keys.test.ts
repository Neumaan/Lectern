import { tenantIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { allocateObjectKey, isDurableObjectClass, objectKeySchema } from "../../index.ts";

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000302");

test("allocates validated tenant-scoped keys and rejects traversal or short opaque segments", () => {
  const key = allocateObjectKey(tenantA, "reusable-asset", () => "asset_12345");
  expect(key).toBe(`${tenantA}/reusable-asset/asset_12345`);
  expect(objectKeySchema.safeParse(`${tenantA}/private-original/../escape`).success).toBe(false);
  expect(objectKeySchema.safeParse(`${tenantA}/private-original/short`).success).toBe(false);
  expect(objectKeySchema.safeParse("not-a-tenant/private-original/asset_12345").success).toBe(false);
  expect(isDurableObjectClass("temporary-processing")).toBe(false);
  expect(isDurableObjectClass("generated-media")).toBe(true);
});
