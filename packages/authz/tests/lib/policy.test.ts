import { artifactIdSchema, tenantIdSchema, userIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { evaluateArtifactAccess } from "../../index.ts";

const tenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000010");
const userId = userIdSchema.parse("0199f0c0-0000-7000-8000-000000000020");
const artifactId = artifactIdSchema.parse("0199f0c0-0000-7000-8000-000000000030");
const target = {
  id: artifactId,
  tenantId,
  ownerId: userId,
  ownerAccountStatus: "active" as const,
  hasPublishedRevision: true,
};

test("denies access by default when context is empty", () => {
  expect(evaluateArtifactAccess({})).toEqual({ allowed: false, reason: "MISSING_CONTEXT" });
});

test("expired owner keeps configured actions only and defaults to view, delete and revoke", () => {
  const base = { kind: "owner" as const, userId, tenantId, entitlement: "expired" as const };
  expect(evaluateArtifactAccess({ actor: base, target, action: "view", nowMs: 1 })).toEqual({ allowed: true });
  expect(evaluateArtifactAccess({ actor: base, target, action: "delete", nowMs: 1 })).toEqual({
    allowed: true,
  });
  expect(evaluateArtifactAccess({ actor: base, target, action: "revoke", nowMs: 1 })).toEqual({
    allowed: true,
  });
  expect(evaluateArtifactAccess({ actor: base, target, action: "edit", nowMs: 1 })).toEqual({
    allowed: false,
    reason: "ENTITLEMENT_EXPIRED",
  });
  const restricted = { ...base, keptActions: ["view"] as const };
  expect(evaluateArtifactAccess({ actor: restricted, target, action: "view", nowMs: 1 })).toEqual({
    allowed: true,
  });
  expect(evaluateArtifactAccess({ actor: restricted, target, action: "delete", nowMs: 1 })).toEqual({
    allowed: false,
    reason: "ENTITLEMENT_EXPIRED",
  });
});
