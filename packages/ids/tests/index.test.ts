import { describe, expect, expectTypeOf, test } from "vitest";
import {
  artifactIdSchema,
  orgIdSchema,
  tenantIdSchema,
  userIdSchema,
  type ArtifactId,
  type OrgId,
  type TenantId,
  type UserId,
} from "../index.ts";

const validUserId = "01945c10-0000-7000-8000-000000000001";
const validTenantId = "01945c10-0000-7000-8000-000000000002";
const validOrgId = "01945c10-0000-7000-8000-000000000003";
const validArtifactId = "01945c10-0000-7000-8000-000000000004";
const uuidV4 = "550e8400-e29b-41d4-a716-446655440000";
const uuidV1 = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";

describe("domain ID schemas", () => {
  test("parses valid UUIDv7 fixtures for each domain ID", () => {
    expect(userIdSchema.parse(validUserId)).toBe(validUserId);
    expect(tenantIdSchema.parse(validTenantId)).toBe(validTenantId);
    expect(orgIdSchema.parse(validOrgId)).toBe(validOrgId);
    expect(artifactIdSchema.parse(validArtifactId)).toBe(validArtifactId);
  });

  test("rejects malformed values and non-v7 UUID versions", () => {
    for (const invalid of ["", "not-a-uuid", uuidV4, uuidV1, `${validUserId}0`]) {
      expect(userIdSchema.safeParse(invalid).success).toBe(false);
      expect(tenantIdSchema.safeParse(invalid).success).toBe(false);
      expect(orgIdSchema.safeParse(invalid).success).toBe(false);
      expect(artifactIdSchema.safeParse(invalid).success).toBe(false);
    }
  });

  test("keeps UserId, TenantId, OrgId and ArtifactId distinct at compile time", () => {
    expectTypeOf<UserId>().not.toEqualTypeOf<TenantId>();
    expectTypeOf<UserId>().not.toEqualTypeOf<OrgId>();
    expectTypeOf<UserId>().not.toEqualTypeOf<ArtifactId>();
    expectTypeOf<TenantId>().not.toEqualTypeOf<OrgId>();
    expectTypeOf<TenantId>().not.toEqualTypeOf<ArtifactId>();
    expectTypeOf<OrgId>().not.toEqualTypeOf<ArtifactId>();
    expectTypeOf<UserId>().not.toEqualTypeOf<string>();
    expect(userIdSchema.parse(validUserId)).toBe(validUserId);
  });
});
