import { tenantIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import {
  allocateObjectKey,
  isDurableObjectClass,
  MAX_SIGNED_URL_LIFETIME_MS,
  TEMPORARY_COPY_TTL_MS,
} from "../index.ts";

const tenantA = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000301");

test("public @acme/storage entry exposes key generation and 24-hour constants", () => {
  expect(TEMPORARY_COPY_TTL_MS).toBe(86_400_000);
  expect(MAX_SIGNED_URL_LIFETIME_MS).toBe(86_400_000);
  expect(isDurableObjectClass("private-original")).toBe(true);
  expect(isDurableObjectClass("temporary-processing")).toBe(false);
  expect(allocateObjectKey(tenantA, "export", () => "opaque-key-1")).toBe(`${tenantA}/export/opaque-key-1`);
});
