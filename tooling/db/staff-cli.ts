import { parseOperationsTenantEnv } from "@acme/config";
import {
  changeStaffGrant,
  createDatabase,
  formatDatabaseError,
  parseDatabaseEnv,
  parseStaffGrantChange,
  type Database,
  type DatabaseSettings,
} from "@acme/db";

type StaffCliOptions = {
  env?: NodeJS.ProcessEnv;
  now?: () => Date;
  openDatabase?: (settings: DatabaseSettings) => Database;
  write?: (message: string) => void;
};

const usage = "Usage: node tooling/db/staff-cli.ts <grant|revoke> <internal user ID> <permission> <reason>";

export function openMigrationDb(
  env: NodeJS.ProcessEnv,
  openDatabase: (settings: DatabaseSettings) => Database = createDatabase,
  write: (message: string) => void = (message) => process.stdout.write(message),
) {
  const settings = parseDatabaseEnv(env);
  return { db: openDatabase({ ...settings, appUrl: settings.migrationUrl }), write };
}

export async function runStaffCli(args: readonly string[], options: StaffCliOptions = {}): Promise<void> {
  if (args.length !== 4) throw new Error(usage);
  const [action, userId, permission, reason] = args;
  const change = parseStaffGrantChange({ action, userId, permission, reason, now: options.now?.() ?? new Date() });
  const env = options.env ?? process.env;
  const tenant = parseOperationsTenantEnv(env);
  if (tenant === undefined) throw new Error("OPERATIONS_TENANT_ID is required for staff grant commands.");
  const { db, write } = openMigrationDb(env, options.openDatabase, options.write);
  try {
    const changed = await db.withTenant(tenant, (tx) => changeStaffGrant(tx, change));
    write(changed ? "Staff grant updated.\n" : "Staff grant already in the requested state.\n");
  } finally {
    await db.close();
  }
}

if (import.meta.main) {
  await runStaffCli(process.argv.slice(2)).catch((error: unknown) => {
    const message =
      error instanceof Error && /^(?:Usage:|(?:Invalid )?OPERATIONS_TENANT_ID\b)/u.test(error.message)
        ? error.message
        : formatDatabaseError(error, "Staff grant command failed");
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  });
}
