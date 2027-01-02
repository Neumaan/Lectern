import { tenantIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { failOpenDatabase, setupCliTest } from "./tests/cli-test-helpers.ts";
import { runStaffCli } from "./staff-cli.ts";

const tenant = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const now = new Date("2026-12-28T09:30:00.000Z");
const env = { APP_PROFILE: "local", OPERATIONS_TENANT_ID: tenant };

test("the owner command uses the migration connection and prints only the outcome", async () => {
  const { db, userId, output, options } = await setupCliTest({ env, now, subject: "user_staff" });
  await runStaffCli(["grant", userId, "ops:readiness", "Staging readiness"], options);
  await runStaffCli(["revoke", userId, "ops:readiness", "Review ended"], options);
  const rows = await db.withTenant(tenant, (tx) =>
    tx.execute("SELECT permission, action, reason FROM app.staff_grant_audit ORDER BY action"),
  );
  expect(rows).toEqual([
    { permission: "ops:readiness", action: "grant", reason: "Staging readiness" },
    { permission: "ops:readiness", action: "revoke", reason: "Review ended" },
  ]);
  expect(output).toEqual(["Staff grant updated.\n", "Staff grant updated.\n"]);
}, 30_000);

test("rejects a blank reason before opening a database connection", async () => {
  await expect(
    runStaffCli(["grant", "0199f0c0-0000-7000-8000-000000000001", "config:history", "  "], {
      env,
      openDatabase: failOpenDatabase("Opened database before validating the command."),
    }),
  ).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["reason"] });
});
