import type { Database } from "@acme/db";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { expect, test } from "vitest";
import { runBillingReportCli } from "./billing-report-cli.ts";
import { failOpenDatabase, setupCliTest } from "./tests/cli-test-helpers.ts";

const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
const now = new Date("2027-02-01T09:00:00.000Z");
const env = { APP_PROFILE: "local", OPERATIONS_TENANT_ID: operationsTenantId };

const setup = () => setupCliTest({ env, now, subject: "user_report_cli" });

async function seedCases(db: Database, tenantId: TenantId): Promise<string> {
  const [mismatch] = await db.withTenant(operationsTenantId, (tx) =>
    tx.execute(
      `INSERT INTO app.billing_mismatches (tenant_id, kind, dodo_reference, account_tenant_id, found_at)
        VALUES (app.current_tenant_id(), 'partial_refund', 'pay_ref_1', $1, $2)
        RETURNING id`,
      [tenantId, now],
    ),
  );
  await db.withTenant(tenantId, async (tx) => {
    await tx.execute("INSERT INTO app.billing_accounts (tenant_id, notice_address) VALUES ($1, $2)", [
      tenantId,
      "hidden@example.com",
    ]);
    await tx.execute(
      `INSERT INTO app.email_messages (tenant_id, message_key, notice, "values", status, attempts,
          next_attempt_at, created_at, settled_at)
        VALUES ($1, 'k1', 'priceChange', '{"body":"private"}'::jsonb, 'failed', 3, $2, $2, $2)`,
      [tenantId, now],
    );
  });
  return String(mismatch?.["id"]);
}

test("lists open cases without PII and resolves a case with a reason", async () => {
  const { db, tenantId, output, options } = await setup();
  const caseId = await seedCases(db, tenantId);

  await runBillingReportCli(["list"], options);
  const listed = output.join("");
  expect(listed).toContain('"type":"mismatch"');
  expect(listed).toContain('"dodoReference":"pay_ref_1"');
  expect(listed).toContain('"type":"failed_email"');
  expect(listed).not.toContain("hidden@example.com");
  expect(listed).not.toContain("private");

  output.length = 0;
  await runBillingReportCli(["resolve", caseId, "Adjusted credits"], options);
  expect(output).toEqual([`Resolved case ${caseId}.\n`]);

  output.length = 0;
  await runBillingReportCli(["list"], options);
  expect(output.join("")).not.toContain(caseId);
}, 30_000);

test("refuses missing or non-direct owner credentials before opening the database", async () => {
  const failOpen = failOpenDatabase("Opened database before checking credentials.");
  await expect(
    runBillingReportCli(["list"], {
      env: {
        APP_PROFILE: "production",
        OPERATIONS_TENANT_ID: operationsTenantId,
        APP_DATABASE_URL: "postgresql://slides_app:pass@db.example.com/slides",
        DB_CONNECT_TIMEOUT_MS: "5000",
        DB_IDLE_TIMEOUT_MS: "10000",
        DB_STATEMENT_TIMEOUT_MS: "5000",
        DB_MAX_CONNECTIONS: "2",
      },
      openDatabase: failOpen,
    }),
  ).rejects.toMatchObject({ fields: ["MIGRATION_DATABASE_URL"] });
  await expect(
    runBillingReportCli(["list"], {
      env: {
        APP_PROFILE: "local",
        OPERATIONS_TENANT_ID: operationsTenantId,
        MIGRATION_DATABASE_URL: "postgresql://slides_app:pass@127.0.0.1:5432/slides_local",
      },
      openDatabase: failOpen,
    }),
  ).rejects.toThrow("Invalid report credentials: direct owner database URL required.");
  await expect(
    runBillingReportCli(["list"], {
      env: {
        APP_PROFILE: "local",
        OPERATIONS_TENANT_ID: operationsTenantId,
        MIGRATION_DATABASE_URL: "postgresql://slides_migrator:pass@ep-cool-pooler.us-east-2.aws.neon.tech/neondb",
      },
      openDatabase: failOpen,
    }),
  ).rejects.toThrow("Invalid report credentials: direct owner database URL required.");
});

test("rejects missing or blank resolution reason before opening the database", async () => {
  const caseId = "0199f0c0-0000-7000-8000-000000000002";
  const failOpen = failOpenDatabase("Opened database before validating command.");
  await expect(runBillingReportCli(["resolve", caseId], { env, openDatabase: failOpen })).rejects.toThrow(
    "Usage:",
  );
  await expect(runBillingReportCli(["resolve", caseId, "   "], { env, openDatabase: failOpen })).rejects.toThrow(
    "Invalid report arguments: reason",
  );
});
