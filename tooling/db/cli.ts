import {
  createPgMigrationExecutor,
  createPgPool,
  formatDatabaseError,
  inspectRuntimeRole,
  loadWorkspaceMigrations,
  MigrationFailure,
  MigrationLockTimeoutFailure,
  parseAppDatabaseEnv,
  parseDatabaseEnv,
  resetDevelopmentDatabase,
  runMigrations,
  type AppDatabaseSettings,
  type DatabasePool,
  type DatabaseSettings,
  type MigrationExecutor,
  type MigrationResult,
} from "@acme/db";
import { resolveProfile, type Profile } from "@acme/config";

export type CliDeps = {
  env?: NodeJS.ProcessEnv;
  createExecutor?: (settings: DatabaseSettings) => MigrationExecutor;
  createRuntimePool?: (settings: AppDatabaseSettings) => DatabasePool;
  executeMigrations?: (executor: MigrationExecutor, profile: Profile) => Promise<MigrationResult>;
  write?: (text: string) => void;
};

/** One sanitized line per run: the session role, migration versions and outcome. Never URLs or credentials. */
type MigrationReport = { command: "migrate"; role: string; outcome: string } & Record<string, unknown>;

async function sessionRole(executor: MigrationExecutor): Promise<string> {
  const [row] = await executor.query<{ role: string }>("SELECT current_user AS role");
  if (row === undefined) throw new Error("Migration session reported no role.");
  return row.role;
}

function stoppedRunReport(error: unknown): Record<string, unknown> | undefined {
  if (error instanceof MigrationFailure) {
    const { migration, applied, sqlState } = error;
    return { outcome: "failed", failed: migration, applied, sqlState };
  }
  if (error instanceof MigrationLockTimeoutFailure) {
    return { outcome: "lock_timeout", applied: [], timeoutMs: error.timeoutMs };
  }
  return undefined;
}

async function migrate(
  executor: MigrationExecutor,
  run: () => Promise<MigrationResult>,
  write: (text: string) => void,
): Promise<void> {
  const role = await sessionRole(executor);
  const report = (fields: Record<string, unknown>) => {
    const line: MigrationReport = { command: "migrate", role, outcome: "migrated", ...fields };
    write(`${JSON.stringify(line)}\n`);
  };
  try {
    const result = await run();
    report({ applied: result.applied, skipped: result.skipped.length });
  } catch (error) {
    const stopped = stoppedRunReport(error);
    if (stopped !== undefined) report(stopped);
    throw error;
  }
}

// Reads only the runtime settings and connects through the runtime pool, as the API does.
async function verifyRuntimeRole(
  env: NodeJS.ProcessEnv,
  write: (text: string) => void,
  createPool: (settings: AppDatabaseSettings) => DatabasePool,
) {
  const pool = createPool(parseAppDatabaseEnv(env, resolveProfile(env)));
  try {
    const report = await inspectRuntimeRole(pool);
    write(`${JSON.stringify({ command: "runtime-role", ...report })}\n`);
    if (!report.restricted) throw new Error("Runtime role is not restricted.");
  } finally {
    await pool.end();
  }
}

export async function runDatabaseCli(args: readonly string[], deps: CliDeps = {}): Promise<void> {
  const env = deps.env ?? process.env;
  const write = deps.write ?? ((text: string) => process.stdout.write(text));
  if (args[0] === "runtime-role") return verifyRuntimeRole(env, write, deps.createRuntimePool ?? createPgPool);
  const profile = resolveProfile(env);
  const settings = parseDatabaseEnv(env, profile);
  const createExecutor = deps.createExecutor ?? createPgMigrationExecutor;
  const execute =
    deps.executeMigrations ??
    (async (executor, activeProfile) =>
      runMigrations(executor, await loadWorkspaceMigrations(activeProfile), settings.migrationLock));
  const executor = createExecutor(settings);
  try {
    if (args[0] === "migrate") {
      await migrate(executor, () => execute(executor, profile), write);
      return;
    }
    if (args[0] === "reset") {
      await resetDevelopmentDatabase(executor, settings.migrationUrl, profile);
      write("Development database reset.\n");
      return;
    }
    throw new Error("Unknown database command. Use migrate, reset or runtime-role.");
  } finally {
    await executor.close();
  }
}

/** Driver and network errors can name hosts, so only configuration fields, error names and codes are printed. */
export function describeCliFailure(error: unknown): string {
  if (typeof error === "object" && error !== null && "fields" in error) return formatDatabaseError(error);
  if (!(error instanceof Error)) return "Database command failed";
  if (/^(?:Unknown database command|Runtime role is not restricted)/u.test(error.message)) return error.message;
  const code = "code" in error && typeof error.code === "string" ? ` ${error.code}` : "";
  return `Database command failed: ${error.name}${code}`;
}

if (import.meta.main) {
  await runDatabaseCli(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(`${describeCliFailure(error)}\n`);
    process.exitCode = 1;
  });
}
