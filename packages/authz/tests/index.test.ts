import { artifactIdSchema, tenantIdSchema, userIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import {
  evaluateArtifactAccess,
  toPublicUnavailableResponse,
  type ArtifactTarget,
  type ShareGrant,
} from "../index.ts";

const tenantA = tenantIdSchema.parse("01945c10-0000-7000-8000-000000000010");
const tenantB = tenantIdSchema.parse("01945c10-0000-7000-8000-000000000011");
const ownerA = userIdSchema.parse("01945c10-0000-7000-8000-000000000020");
const otherUser = userIdSchema.parse("01945c10-0000-7000-8000-000000000021");
const artifactA = artifactIdSchema.parse("01945c10-0000-7000-8000-000000000030");
const otherArtifact = artifactIdSchema.parse("01945c10-0000-7000-8000-000000000031");
const nowMs = 1_700_000_000_000;
const target: ArtifactTarget = {
  id: artifactA,
  tenantId: tenantA,
  ownerId: ownerA,
  ownerAccountStatus: "active",
  hasPublishedRevision: true,
};
const grant: ShareGrant = {
  artifactId: artifactA,
  revoked: false,
  expiresAtMs: nowMs + 60_000,
  permissions: { view: true, comment: true, download: false },
};

test("allows paid owner editing and expired owner viewing, deleting and revocation, denying download", () => {
  const paid = { kind: "owner" as const, userId: ownerA, tenantId: tenantA, entitlement: "active" as const };
  const expired = { ...paid, entitlement: "expired" as const };
  expect(evaluateArtifactAccess({ actor: paid, target, action: "edit", nowMs })).toEqual({ allowed: true });
  expect(evaluateArtifactAccess({ actor: expired, target, action: "view", nowMs })).toEqual({ allowed: true });
  expect(evaluateArtifactAccess({ actor: expired, target, action: "delete", nowMs })).toEqual({ allowed: true });
  expect(evaluateArtifactAccess({ actor: expired, target, action: "revoke", nowMs })).toEqual({ allowed: true });
  expect(evaluateArtifactAccess({ actor: expired, target, action: "download", nowMs })).toEqual({
    allowed: false,
    reason: "ENTITLEMENT_EXPIRED",
  });
  expect(evaluateArtifactAccess({ actor: expired, target, action: "edit", nowMs })).toEqual({
    allowed: false,
    reason: "ENTITLEMENT_EXPIRED",
  });
});

test("denies cross-tenant owner, non-owner and missing context", () => {
  const cross = { kind: "owner" as const, userId: ownerA, tenantId: tenantB, entitlement: "active" as const };
  const nonOwner = {
    kind: "owner" as const,
    userId: otherUser,
    tenantId: tenantA,
    entitlement: "active" as const,
  };
  expect(evaluateArtifactAccess({ actor: cross, target, action: "view", nowMs })).toEqual({
    allowed: false,
    reason: "TENANT_MISMATCH",
  });
  expect(evaluateArtifactAccess({ actor: nonOwner, target, action: "view", nowMs })).toEqual({
    allowed: false,
    reason: "NOT_OWNER",
  });
  expect(evaluateArtifactAccess({ target, action: "view", nowMs })).toEqual({
    allowed: false,
    reason: "MISSING_CONTEXT",
  });
});

test("enforces Guest grant permissions", () => {
  const guest = { kind: "guest" as const, grant };
  const downloadGrant: ShareGrant = {
    ...grant,
    permissions: { ...grant.permissions, download: true, comment: false },
  };
  const downloader = { kind: "guest" as const, grant: downloadGrant };
  expect(evaluateArtifactAccess({ actor: guest, target, action: "view", nowMs })).toEqual({ allowed: true });
  expect(evaluateArtifactAccess({ actor: guest, target, action: "comment", nowMs })).toEqual({ allowed: true });
  expect(evaluateArtifactAccess({ actor: guest, target, action: "download", nowMs })).toEqual({
    allowed: false,
    reason: "GRANT_PERMISSION_DENIED",
  });
  expect(evaluateArtifactAccess({ actor: downloader, target, action: "download", nowMs })).toEqual({
    allowed: true,
  });
  expect(evaluateArtifactAccess({ actor: downloader, target, action: "edit", nowMs })).toEqual({
    allowed: false,
    reason: "GRANT_PERMISSION_DENIED",
  });
  expect(evaluateArtifactAccess({ actor: guest, target, action: "edit", nowMs })).toEqual({
    allowed: false,
    reason: "GRANT_PERMISSION_DENIED",
  });
});

test("rejects mismatched, revoked, expired grants and unpublished artifacts", () => {
  const check = (g: ShareGrant, published = true) =>
    evaluateArtifactAccess({
      actor: { kind: "guest", grant: g },
      target: { ...target, hasPublishedRevision: published },
      action: "view",
      nowMs,
    });
  expect(check({ ...grant, expiresAtMs: null })).toEqual({ allowed: true });
  expect(check({ ...grant, artifactId: otherArtifact })).toEqual({ allowed: false, reason: "GRANT_REQUIRED" });
  expect(check({ ...grant, revoked: true })).toEqual({ allowed: false, reason: "GRANT_REVOKED" });
  expect(check({ ...grant, expiresAtMs: nowMs })).toEqual({ allowed: false, reason: "GRANT_EXPIRED" });
  expect(check({ ...grant, expiresAtMs: Number.NaN })).toEqual({ allowed: false, reason: "GRANT_EXPIRED" });
  expect(check(grant, false)).toEqual({ allowed: false, reason: "NO_PUBLISHED_REVISION" });
});

test("makes a disabled owner's share grants unavailable to Guests", () => {
  const disabledTarget = { ...target, ownerAccountStatus: "disabled" as const };
  const actor = {
    kind: "guest" as const,
    grant: { ...grant, permissions: { view: true, comment: true, download: true } },
  };
  for (const action of ["view", "comment", "download"] as const) {
    expect(evaluateArtifactAccess({ actor, target: disabledTarget, action, nowMs })).toEqual({
      allowed: false,
      reason: "OWNER_ACCOUNT_DISABLED",
    });
  }
  expect(toPublicUnavailableResponse()).toEqual({ status: 404, code: "NOT_FOUND" });
});

test("maps denied and missing artifacts to the same public unavailable code, leaving the copy to the caller", () => {
  expect(toPublicUnavailableResponse()).toEqual({ status: 404, code: "NOT_FOUND" });
});
