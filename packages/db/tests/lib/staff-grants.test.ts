import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { createMigratedPglitePool } from "../../../../tests/fakes/runtime-config-harness.ts";
import {
  changeStaffGrant,
  createDatabase,
  listStaffPermissions,
  parseAppDatabaseEnv,
  provisionAccount,
} from "../../index.ts";

const operationsTenant = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const now = new Date("2026-12-28T09:30:00.000Z");

async function setupStaffFixture() {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  onTestFinished(() => pool.end());
  const db = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const staff = await provisionAccount(pool, { provider: "clerk", subject: "user_staff", settings: {}, now });
  const customer = await provisionAccount(pool, {
    provider: "clerk",
    subject: "user_customer",
    settings: {},
    now,
  });
  const change = {
    action: "grant",
    userId: staff.userId,
    permission: "config:history",
    reason: "Review published versions",
    now,
  } as const;
  return { pool, db, staff, customer, change };
}

test("scopes grants to the operations tenant and audits only effective changes", async () => {
  const { pool, db, staff, customer, change } = await setupStaffFixture();
  await expect(db.withTenant(operationsTenant, (tx) => changeStaffGrant(tx, change))).rejects.toMatchObject({
    code: "42501",
  });
  await pool.query("RESET ROLE");
  expect(await db.withTenant(operationsTenant, (tx) => changeStaffGrant(tx, change))).toBe(true);
  expect(await db.withTenant(operationsTenant, (tx) => changeStaffGrant(tx, change))).toBe(false);
  await pool.query("SET ROLE slides_app");
  expect(await db.withTenant(operationsTenant, (tx) => listStaffPermissions(tx, staff.userId))).toEqual([
    "config:history",
  ]);
  expect(await db.withTenant(operationsTenant, (tx) => listStaffPermissions(tx, customer.userId))).toEqual([]);
  expect(await db.withTenant(staff.tenantId, (tx) => listStaffPermissions(tx, staff.userId))).toEqual([]);
  await pool.query("RESET ROLE");
  expect(
    await db.withTenant(operationsTenant, (tx) =>
      changeStaffGrant(tx, { ...change, action: "revoke", reason: "Access review" }),
    ),
  ).toBe(true);
  const audit = await db.withTenant(operationsTenant, (tx) =>
    tx.execute("SELECT action, reason, changed_at FROM app.staff_grant_audit ORDER BY action"),
  );
  expect(audit).toEqual([
    { action: "grant", reason: "Review published versions", changed_at: now },
    { action: "revoke", reason: "Access review", changed_at: now },
  ]);
  await pool.query("SET ROLE slides_app");
  expect(await db.withTenant(operationsTenant, (tx) => listStaffPermissions(tx, staff.userId))).toEqual([]);
}, 30_000);
