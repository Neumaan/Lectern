import { createDatabase, parseAppDatabaseEnv, provisionAccount } from "@acme/db";
import { tenantIdSchema } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { createMigratedPglitePool } from "../../tests/fakes/runtime-config-harness.ts";
import { runStaffCli } from "./staff-cli.ts";

const tenant = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");
const now = new Date("2026-12-28T09:30:00.000Z");
const env = { APP_PROFILE: "local", OPERATIONS_TENANT_ID: tenant };

test("the owner command uses the migration connection and prints only the outcome", async () => {
  const pool = await createMigratedPglitePool();
  onTestFinished(() => pool.end());
  const db = createDatabase(parseAppDatabaseEnv(env), pool);
  const account = await provisionAccount(pool, { provider: "clerk", subject: "user_staff", settings: {}, now });
  const output: string[] = [];
  const commands = {
    env,
    now: () => now,
    openDatabase: (settings: { appUrl: string; migrationUrl: string }) => {
      expect(settings.appUrl).toBe(settings.migrationUrl);
      return { ...db, close: () => Promise.resolve() };
    },
    write: (message: string) => output.push(message),
  };
  await runStaffCli(["grant", account.userId, "ops:readiness", "Staging readiness"], commands);
  await runStaffCli(["revoke", account.userId, "ops:readiness", "Review ended"], commands);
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
      openDatabase: () => {
        throw new Error("Opened database before validating the command.");
      },
    }),
  ).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["reason"] });
});
