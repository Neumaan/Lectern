import {
  createPgMigrationExecutor,
  formatDatabaseError,
  loadWorkspaceMigrations,
  parseDatabaseEnv,
  resetDevelopmentDatabase,
  runMigrations,
  type DatabaseSettings,
  type MigrationExecutor,
  type MigrationResult,
} from "@acme/db";
import { resolveProfile, type Profile } from "@acme/config";

export type CliDeps = {
  env?: NodeJS.ProcessEnv;
  createExecutor?: (settings: DatabaseSettings) => MigrationExecutor;
  executeMigrations?: (executor: MigrationExecutor, profile: Profile) => Promise<MigrationResult>;
  write?: (text: string) => void;
};

export async function runDatabaseCli(args: readonly string[], deps: CliDeps = {}): Promise<void> {
  const env = deps.env ?? process.env;
  const profile = resolveProfile(env);
  const settings = parseDatabaseEnv(env, profile);
  const createExecutor = deps.createExecutor ?? createPgMigrationExecutor;
  const execute =
    deps.executeMigrations ??
    (async (executor, activeProfile) =>
      runMigrations(executor, await loadWorkspaceMigrations(activeProfile), settings.migrationLock));
  const write = deps.write ?? ((text: string) => process.stdout.write(text));
  const executor = createExecutor(settings);
  try {
    if (args[0] === "migrate") {
      const result = await execute(executor, profile);
      write(
        `Migrations applied ${result.applied.length}, skipped ${result.skipped.length}, concurrent ${result.concurrent.length}.\n`,
      );
      return;
    }
    if (args[0] === "reset") {
      await resetDevelopmentDatabase(executor, settings.migrationUrl, profile);
      write("Development database reset.\n");
      return;
    }
    throw new Error("Unknown database command. Use migrate or reset.");
  } finally {
    await executor.close();
  }
}

if (import.meta.main) {
  await runDatabaseCli(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(`${formatDatabaseError(error)}\n`);
    process.exitCode = 1;
  });
}
