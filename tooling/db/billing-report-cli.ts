import { listOpenBillingCases, resolveBillingCase, type OpenBillingCases } from "@acme/billing";
import { parseOperationsTenantEnv } from "@acme/config";
import {
  createDatabase,
  formatDatabaseError,
  parseDatabaseEnv,
  type Database,
  type DatabaseSettings,
} from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";

type BillingReportCliOptions = {
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
  openDatabase?: (settings: DatabaseSettings) => Database;
  write?: (message: string) => void;
};

type ReportCommand = { kind: "list" } | { kind: "resolve"; caseId: string; reason: string };

const usage = "Usage: node tooling/db/billing-report-cli.ts list | resolve <caseId> <reason>";

const resolveArgsSchema = z.object({
  caseId: z.uuid(),
  reason: z.string().trim().min(1).max(500),
});

function parseArgs(args: readonly string[]): ReportCommand {
  const [command, caseId, reason] = args;
  if (command === "list" && args.length === 1) return { kind: "list" };
  if (command === "resolve" && args.length === 3) {
    const parsed = resolveArgsSchema.safeParse({ caseId, reason });
    if (!parsed.success) {
      const fields = parsed.error.issues.map((issue) => issue.path.join(".") || "args");
      throw new Error(`Invalid report arguments: ${fields.join(", ")}`);
    }
    return { kind: "resolve", ...parsed.data };
  }
  throw new Error(usage);
}

function assertDirectOwnerUrl(migrationUrl: string): void {
  const url = new URL(migrationUrl);
  if (url.username === "slides_app" || url.hostname.toLowerCase().includes("-pooler")) {
    throw new Error("Invalid report credentials: direct owner database URL required.");
  }
}

function requireOperationsTenant(env: NodeJS.ProcessEnv): TenantId {
  const operationsTenantId = parseOperationsTenantEnv(env);
  if (operationsTenantId === undefined) {
    throw new Error("Invalid report arguments: OPERATIONS_TENANT_ID");
  }
  return operationsTenantId;
}

function formatOpenCases(cases: OpenBillingCases): string[] {
  const lines: string[] = [];
  for (const item of cases.mismatches) {
    lines.push(`${JSON.stringify({ type: "mismatch", ...item })}\n`);
  }
  for (const item of cases.failedEmails) {
    lines.push(`${JSON.stringify({ type: "failed_email", ...item })}\n`);
  }
  for (const item of cases.excessUsage) {
    lines.push(`${JSON.stringify({ type: "excess_usage", ...item })}\n`);
  }
  if (lines.length === 0) lines.push("No open billing cases.\n");
  return lines;
}

/** Lists open PII-free billing cases or resolves a mismatch using the owner's direct database credentials. */
export async function runBillingReportCli(
  args: readonly string[],
  options: BillingReportCliOptions = {},
): Promise<void> {
  const command = parseArgs(args);
  const env = options.env ?? process.env;
  const operationsTenantId = requireOperationsTenant(env);
  const settings = parseDatabaseEnv(env);
  assertDirectOwnerUrl(settings.migrationUrl);
  const db = (options.openDatabase ?? createDatabase)({ ...settings, appUrl: settings.migrationUrl });
  const write = options.write ?? ((message: string) => process.stdout.write(message));
  const now = options.now?.() ?? new Date();
  try {
    if (command.kind === "list") {
      for (const line of formatOpenCases(await listOpenBillingCases(db, operationsTenantId))) write(line);
      return;
    }
    const result = await resolveBillingCase(db, operationsTenantId, {
      caseId: command.caseId,
      reason: command.reason,
      resolvedBy: "owner",
      now,
    });
    if (!result.resolved) {
      write(`Case not found or already resolved: ${command.caseId}\n`);
      process.exitCode = 1;
      return;
    }
    write(`Resolved case ${command.caseId}.\n`);
  } finally {
    await db.close();
  }
}

if (import.meta.main) {
  await runBillingReportCli(process.argv.slice(2)).catch((error: unknown) => {
    const message =
      error instanceof Error && /^(?:Usage:|Invalid report )/u.test(error.message)
        ? error.message
        : formatDatabaseError(error, "Billing report command failed");
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
}
