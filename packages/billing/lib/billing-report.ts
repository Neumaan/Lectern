import type { Database, TenantTransaction } from "@acme/db";
import { ValidationFailure } from "@acme/errors";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { z } from "zod";
import { bigintSchema } from "./pricing.ts";

const mismatchRowSchema = z.object({
  id: z.string(),
  kind: z.string(),
  dodo_reference: z.string(),
  account_tenant_id: tenantIdSchema.nullable(),
  found_at: z.date(),
});

const failedEmailRowSchema = z.object({
  id: z.string(),
  tenant_id: tenantIdSchema,
  notice: z.string(),
  message_key: z.string(),
  attempts: bigintSchema,
  updated_at: z.date(),
});

const excessUsageRowSchema = z.object({
  id: z.string(),
  tenant_id: tenantIdSchema,
  action_key: z.string(),
  amount: bigintSchema,
  excess: bigintSchema,
  closed_at: z.date(),
});

const reconciledRowSchema = z.object({ resolved: z.boolean() });

const resolveCaseInputSchema = z.object({
  caseId: z.uuid(),
  reason: z.string().trim().min(1).max(500),
  resolvedBy: z.string().trim().min(1).max(200),
  now: z.date(),
});

const autoResolveInputSchema = z.object({
  kind: z.string().trim().min(1).max(64),
  dodoReference: z.string().trim().min(1).max(200),
  now: z.date(),
});

export type OpenBillingMismatch = {
  id: string;
  kind: string;
  dodoReference: string;
  accountTenantId: TenantId | null;
  foundAt: Date;
};

export type FailedEmailCase = {
  id: string;
  tenantId: TenantId;
  notice: string;
  messageKey: string;
  attempts: number;
  updatedAt: Date;
};

export type ExcessUsageCase = {
  id: string;
  tenantId: TenantId;
  actionKey: string;
  amount: number;
  excess: number;
  closedAt: Date;
};

export type OpenBillingCases = {
  mismatches: OpenBillingMismatch[];
  failedEmails: FailedEmailCase[];
  excessUsage: ExcessUsageCase[];
};

export type ResolveBillingCaseInput = {
  caseId: string;
  reason: string;
  resolvedBy: string;
  now: Date;
};

export type AutoResolveCaseInput = {
  kind: string;
  dodoReference: string;
  now: Date;
};

function throwValidation(error: z.ZodError): never {
  throw new ValidationFailure({
    code: "VALIDATION_ERROR",
    fields: error.issues.map((issue) => issue.path.join(".") || "input"),
  });
}

async function queryOpenMismatches(tx: TenantTransaction): Promise<OpenBillingMismatch[]> {
  const rows = await tx.execute(
    `SELECT id, kind, dodo_reference, account_tenant_id, found_at
      FROM app.billing_mismatches
      WHERE tenant_id = app.current_tenant_id() AND resolved_at IS NULL
      ORDER BY found_at ASC, id ASC`,
  );
  return rows.map((row) => {
    const parsed = mismatchRowSchema.parse(row);
    return {
      id: parsed.id,
      kind: parsed.kind,
      dodoReference: parsed.dodo_reference,
      accountTenantId: parsed.account_tenant_id,
      foundAt: parsed.found_at,
    };
  });
}

async function queryFailedEmails(tx: TenantTransaction): Promise<FailedEmailCase[]> {
  const rows = await tx.execute(
    `SELECT id, tenant_id, notice, message_key, attempts, COALESCE(settled_at, created_at) AS updated_at
      FROM app.email_messages
      WHERE status = 'failed'
      ORDER BY updated_at ASC, id ASC`,
  );
  return rows.map((row) => {
    const parsed = failedEmailRowSchema.parse(row);
    return {
      id: parsed.id,
      tenantId: parsed.tenant_id,
      notice: parsed.notice,
      messageKey: parsed.message_key,
      attempts: parsed.attempts,
      updatedAt: parsed.updated_at,
    };
  });
}

async function queryExcessUsage(tx: TenantTransaction): Promise<ExcessUsageCase[]> {
  const rows = await tx.execute(
    `SELECT id, tenant_id, action_key, amount, excess, closed_at
      FROM app.credit_holds
      WHERE excess > 0
      ORDER BY closed_at ASC, id ASC`,
  );
  return rows.map((row) => {
    const parsed = excessUsageRowSchema.parse(row);
    return {
      id: parsed.id,
      tenantId: parsed.tenant_id,
      actionKey: parsed.action_key,
      amount: parsed.amount,
      excess: parsed.excess,
      closedAt: parsed.closed_at,
    };
  });
}

/**
 * Lists unresolved billing mismatches, failed emails and excess-usage holds without PII.
 * Must be called with the owner's direct database connection so cross-tenant reads apply.
 */
export function listOpenBillingCases(
  database: Pick<Database, "withTenant">,
  operationsTenantId: TenantId,
): Promise<OpenBillingCases> {
  return database.withTenant(operationsTenantId, async (tx) => {
    const mismatches = await queryOpenMismatches(tx);
    const failedEmails = await queryFailedEmails(tx);
    const excessUsage = await queryExcessUsage(tx);
    return { mismatches, failedEmails, excessUsage };
  });
}

/** Marks one open mismatch resolved with an audited reason and actor. */
export async function resolveBillingCase(
  database: Pick<Database, "withTenant">,
  operationsTenantId: TenantId,
  input: ResolveBillingCaseInput,
): Promise<{ resolved: boolean }> {
  const parsed = resolveCaseInputSchema.safeParse(input);
  if (!parsed.success) throwValidation(parsed.error);
  const { caseId, reason, resolvedBy, now } = parsed.data;
  const rows = await database.withTenant(operationsTenantId, (tx) =>
    tx.execute(
      `UPDATE app.billing_mismatches
        SET resolved_at = $2,
            resolved_reason = $3,
            resolved_by = $4
        WHERE tenant_id = app.current_tenant_id()
          AND id = $1
          AND resolved_at IS NULL
        RETURNING id`,
      [caseId, now, reason, resolvedBy],
    ),
  );
  return { resolved: rows.length > 0 };
}

/** Automatically resolves an open mismatch as reconciled once Dodo and Lectern agree. */
export async function autoResolveMatchingCase(
  tx: TenantTransaction,
  operationsTenantId: TenantId,
  input: AutoResolveCaseInput,
): Promise<{ resolved: boolean }> {
  const parsed = autoResolveInputSchema.safeParse(input);
  if (!parsed.success) throwValidation(parsed.error);
  const currentTenant = await tx.currentTenantId();
  if (currentTenant !== operationsTenantId) {
    throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["operationsTenantId"] });
  }
  const [row] = await tx.execute("SELECT app.reconcile_billing_mismatch($1, $2, $3::timestamptz) AS resolved", [
    parsed.data.kind,
    parsed.data.dodoReference,
    parsed.data.now,
  ]);
  return { resolved: reconciledRowSchema.parse(row).resolved };
}

/** Reports the new-findings count to monitoring only when at least one finding exists. */
export async function reportNewFindings(
  count: number,
  sendAlert: (count: number) => Promise<void> | void,
): Promise<boolean> {
  if (count <= 0) return false;
  await sendAlert(count);
  return true;
}
