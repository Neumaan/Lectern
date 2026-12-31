import { correctCredits, type Correction } from "@acme/billing";
import {
  createDatabase,
  formatDatabaseError,
  parseDatabaseEnv,
  type Database,
  type DatabaseSettings,
} from "@acme/db";
import { tenantIdSchema, type TenantId } from "@acme/ids";
import { z } from "zod";

type CreditsCliOptions = {
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
  openDatabase?: (settings: DatabaseSettings) => Database;
  write?: (message: string) => void;
};

const usage =
  "Usage: node tooling/db/credits-cli.ts <tenantId> <credits> <key> <operator> <reason> [expiresAtIso]";

const argsSchema = z
  .object({
    tenantId: tenantIdSchema,
    credits: z
      .string()
      .regex(/^-?\d+$/u)
      .transform(Number)
      .refine((value) => Number.isSafeInteger(value) && value !== 0),
    key: z.string().trim().min(1).max(255),
    operator: z.string().trim().min(1).max(255),
    reason: z.string().trim().min(1).max(500),
    expiresAt: z.iso
      .datetime({ offset: true })
      .transform((value) => new Date(value))
      .optional(),
  })
  .refine((value) => value.credits < 0 || value.expiresAt !== undefined, { path: ["expiresAt"] });

function parseArgs(args: readonly string[], now: Date): { tenantId: TenantId; correction: Correction } {
  if (args.length < 5 || args.length > 6) throw new Error(usage);
  const [tenantId, credits, key, operator, reason, expiresAt] = args;
  const parsed = argsSchema.safeParse({ tenantId, credits, key, operator, reason, expiresAt });
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join(".") || "args");
    throw new Error(`Invalid correction arguments: ${fields.join(", ")}`);
  }
  const { tenantId: parsedTenant, ...correction } = parsed.data;
  if (correction.credits > 0 && (correction.expiresAt === undefined || correction.expiresAt <= now)) {
    throw new Error("Invalid correction arguments: expiresAt");
  }
  if (correction.credits < 0 && correction.expiresAt !== undefined) {
    throw new Error("Invalid correction arguments: expiresAt");
  }
  return { tenantId: parsedTenant, correction };
}

/** Runs an audited credit correction using the owner's direct database credentials. */
export async function runCreditsCli(args: readonly string[], options: CreditsCliOptions = {}): Promise<void> {
  const now = options.now?.() ?? new Date();
  const { tenantId, correction } = parseArgs(args, now);
  const settings = parseDatabaseEnv(options.env ?? process.env);
  const db = (options.openDatabase ?? createDatabase)({ ...settings, appUrl: settings.migrationUrl });
  const write = options.write ?? ((message: string) => process.stdout.write(message));
  try {
    const result = await db.withTenant(tenantId, (tx) => correctCredits(tx, correction, now));
    if (result.status === "refused") {
      write(`Refused: ${result.available} credits available, ${result.needed} needed.\n`);
      process.exitCode = 1;
    } else if (result.status === "repeated") {
      write("Correction already applied.\n");
    } else {
      write("Credits corrected.\n");
    }
  } finally {
    await db.close();
  }
}

if (import.meta.main) {
  await runCreditsCli(process.argv.slice(2)).catch((error: unknown) => {
    const message =
      error instanceof Error && /^(?:Usage:|Invalid correction arguments:)/u.test(error.message)
        ? error.message
        : formatDatabaseError(error, "Credit correction command failed");
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
}
