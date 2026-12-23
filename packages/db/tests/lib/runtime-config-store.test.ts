import { tenantIdSchema, userIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import {
  computeConfigRequestHash,
  toAuditRecord,
  toEnvelope,
  toVersionRecord,
  versionRowSchema,
} from "../../index.ts";

test("hashes objects identically regardless of key order", () => {
  expect(computeConfigRequestHash({ b: 2, a: { d: 4, c: 3 } })).toBe(
    computeConfigRequestHash({ a: { c: 3, d: 4 }, b: 2 }),
  );
  expect(computeConfigRequestHash({ a: 1 })).not.toBe(computeConfigRequestHash({ a: 2 }));
  expect(tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000010")).toBe(
    "0199f0c0-0000-7000-8000-000000000010",
  );
});

test("maps validated version and audit rows and rejects invalid payloads", () => {
  const row = versionRowSchema.parse({
    version: "1",
    schema_version: 1,
    payload: { appName: "Studio", artifactTypes: [{ key: "slides", label: "Slides", available: true }] },
    actor_id: "0199f0c0-0000-7000-8000-000000000001",
    source_version: null,
    reason: null,
    published_at: new Date("2026-12-23T12:00:00.000Z"),
  });
  expect(toEnvelope(row).settingsVersion).toBe(1);
  expect(toVersionRecord(row).settings.appName).toBe("Studio");
  expect(
    toAuditRecord({
      id: "audit-1",
      action: "publish",
      actor_id: userIdSchema.parse("0199f0c0-0000-7000-8000-000000000001"),
      previous_version: null,
      resulting_version: 1,
      source_version: null,
      reason: "Initial",
      created_at: "2026-12-23T12:00:00.000Z",
    }).action,
  ).toBe("publish");
  expect(() => toEnvelope({ ...row, payload: { appName: "" } })).toThrow();
  expect(() => toEnvelope({ ...row, schema_version: 99 })).toThrow();
});
