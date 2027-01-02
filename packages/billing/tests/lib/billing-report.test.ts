import { createDatabase, parseAppDatabaseEnv, provisionAccount } from "@acme/db";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { expect, onTestFinished, test } from "vitest";
import { createMigratedPglitePool } from "../../../../tests/fakes/runtime-config-harness.ts";
import {
  autoResolveMatchingCase,
  listOpenBillingCases,
  reportNewFindings,
  resolveBillingCase,
} from "../../index.ts";

const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000001");
const baseTime = new Date("2027-02-01T09:00:00.000Z");
const resolvedTime = new Date("2027-02-02T10:00:00.000Z");

async function setupDatabase(useRuntimeRole = false) {
  const pool = await createMigratedPglitePool({ useRuntimeRole });
  onTestFinished(() => pool.end());
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const account = await provisionAccount(pool, {
    provider: "clerk",
    subject: "user_billing_report",
    settings: {},
    now: baseTime,
  });
  return { database, tenantId: account.tenantId };
}

async function seedMismatch(
  database: ReturnType<typeof createDatabase>,
  kind: string,
  reference: string,
  accountTenantId: TenantId | null,
): Promise<string> {
  const [row] = await database.withTenant(operationsTenantId, (tx) =>
    tx.execute(
      `INSERT INTO app.billing_mismatches (tenant_id, kind, dodo_reference, account_tenant_id, found_at)
        VALUES (app.current_tenant_id(), $1, $2, $3, $4)
        RETURNING id`,
      [kind, reference, accountTenantId, baseTime],
    ),
  );
  return String(row?.["id"]);
}

async function seedFailedEmailAndExcessHold(database: ReturnType<typeof createDatabase>, tenantId: TenantId) {
  await database.withTenant(tenantId, async (tx) => {
    await tx.execute("INSERT INTO app.billing_accounts (tenant_id, notice_address) VALUES ($1, $2)", [
      tenantId,
      "secret-owner@example.com",
    ]);
    await tx.execute(
      `INSERT INTO app.email_messages (tenant_id, message_key, notice, "values", status, attempts,
          next_attempt_at, created_at, settled_at)
        VALUES ($1, 'low_credits:2027-02', 'lowCredits', $2::jsonb, 'failed', 4, $3, $3, $3)`,
      [tenantId, JSON.stringify({ recipientName: "Alice Secret", email: "secret-owner@example.com" }), baseTime],
    );
    await tx.execute(
      `INSERT INTO app.credit_holds (tenant_id, action_key, steps, settings_version,
          provider_cost_micros_per_credit, minimum_charge_credits, estimate_margin_percent,
          unknown_cost_hold_hours, estimate, amount, status, deadline, charge, excess, created_at, closed_at)
        VALUES ($1, 'act_excess_1', $2::jsonb, 1, 10000, 1, 25, 24, 10, 12, 'settled', $3, 12, 7, $3, $3)`,
      [tenantId, JSON.stringify([{ key: "s1", expectedCostMicros: 100_000 }]), baseTime],
    );
  });
}

function assertEmailAndHold(report: Awaited<ReturnType<typeof listOpenBillingCases>>, tenantId: TenantId) {
  expect(report.failedEmails).toHaveLength(1);
  expect(report.excessUsage).toHaveLength(1);
  expect(report.failedEmails[0]).toMatchObject({
    tenantId,
    notice: "lowCredits",
    messageKey: "low_credits:2027-02",
    attempts: 4,
    updatedAt: baseTime,
  });
  expect(report.excessUsage[0]).toMatchObject({
    tenantId,
    actionKey: "act_excess_1",
    amount: 12,
    excess: 7,
    closedAt: baseTime,
  });
}

function assertReportShape(
  report: Awaited<ReturnType<typeof listOpenBillingCases>>,
  ids: { tenantId: TenantId; idMismatch: string; idSecond: string; idPartial: string },
) {
  expect(report.mismatches).toEqual([
    {
      id: ids.idMismatch,
      kind: "unknown_purchase",
      dodoReference: "pay_unknown_1",
      accountTenantId: null,
      foundAt: baseTime,
    },
    {
      id: ids.idSecond,
      kind: "second_subscription",
      dodoReference: "sub_second_1",
      accountTenantId: ids.tenantId,
      foundAt: baseTime,
    },
    {
      id: ids.idPartial,
      kind: "partial_refund",
      dodoReference: "pay_partial_1",
      accountTenantId: ids.tenantId,
      foundAt: baseTime,
    },
  ]);
  assertEmailAndHold(report, ids.tenantId);
}

test("lists mismatches, second subscriptions, partial refunds, failed emails and excess usage without PII", async () => {
  const { database, tenantId } = await setupDatabase();
  const idMismatch = await seedMismatch(database, "unknown_purchase", "pay_unknown_1", null);
  const idSecond = await seedMismatch(database, "second_subscription", "sub_second_1", tenantId);
  const idPartial = await seedMismatch(database, "partial_refund", "pay_partial_1", tenantId);
  await seedFailedEmailAndExcessHold(database, tenantId);
  const report = await listOpenBillingCases(database, operationsTenantId);
  assertReportShape(report, { tenantId, idMismatch, idSecond, idPartial });
  const serialized = JSON.stringify(report);
  for (const forbidden of [
    "secret-owner@example.com",
    "Alice Secret",
    "recipientName",
    "notice_address",
    "values",
  ]) {
    expect(serialized).not.toContain(forbidden);
  }
}, 30_000);

test("resolving a case with a reason removes it from open cases and persists audit fields", async () => {
  const { database, tenantId } = await setupDatabase();
  const caseId = await seedMismatch(database, "partial_refund", "pay_partial_2", tenantId);

  const first = await resolveBillingCase(database, operationsTenantId, {
    caseId,
    reason: "Credits adjusted manually",
    resolvedBy: "owner",
    now: resolvedTime,
  });
  expect(first).toEqual({ resolved: true });
  const repeat = await resolveBillingCase(database, operationsTenantId, {
    caseId,
    reason: "Second attempt",
    resolvedBy: "owner",
    now: resolvedTime,
  });
  expect(repeat).toEqual({ resolved: false });

  const open = await listOpenBillingCases(database, operationsTenantId);
  expect(open.mismatches).toEqual([]);
  const [stored] = await database.withTenant(operationsTenantId, (tx) =>
    tx.execute("SELECT resolved_reason, resolved_by, resolved_at FROM app.billing_mismatches WHERE id = $1", [
      caseId,
    ]),
  );
  expect(stored).toEqual({
    resolved_reason: "Credits adjusted manually",
    resolved_by: "owner",
    resolved_at: resolvedTime,
  });
}, 30_000);

test("auto-resolves matching cases when Dodo and Lectern agree even under the runtime role", async () => {
  const { database, tenantId } = await setupDatabase(true);
  const caseId = await seedMismatch(database, "unknown_purchase", "pay_sync_later", tenantId);

  await expect(
    resolveBillingCase(database, operationsTenantId, {
      caseId,
      reason: "Unauthorized runtime update",
      resolvedBy: "slides_app",
      now: resolvedTime,
    }),
  ).rejects.toMatchObject({ code: "42501" });

  const reconciled = await database.withTenant(operationsTenantId, (tx) =>
    autoResolveMatchingCase(tx, operationsTenantId, {
      kind: "unknown_purchase",
      dodoReference: "pay_sync_later",
      now: resolvedTime,
    }),
  );
  expect(reconciled).toEqual({ resolved: true });

  const [stored] = await database.withTenant(operationsTenantId, (tx) =>
    tx.execute("SELECT resolved_reason, resolved_by, resolved_at FROM app.billing_mismatches WHERE id = $1", [
      caseId,
    ]),
  );
  expect(stored).toEqual({
    resolved_reason: "reconciled",
    resolved_by: "system",
    resolved_at: resolvedTime,
  });
}, 30_000);

test("rejects empty resolution reason with ValidationFailure", async () => {
  const { database } = await setupDatabase();
  const caseId = "0199f0c0-0000-7000-8000-000000000099";

  await expect(
    resolveBillingCase(database, operationsTenantId, {
      caseId,
      reason: "   ",
      resolvedBy: "owner",
      now: resolvedTime,
    }),
  ).rejects.toMatchObject({ code: "VALIDATION_ERROR", fields: ["reason"] });
}, 30_000);

test("reportNewFindings sends alert only when count is greater than zero", async () => {
  const alerts: number[] = [];
  const sendAlert = (count: number) => {
    alerts.push(count);
  };

  expect(await reportNewFindings(0, sendAlert)).toBe(false);
  expect(alerts).toEqual([]);
  expect(await reportNewFindings(3, sendAlert)).toBe(true);
  expect(alerts).toEqual([3]);
});
