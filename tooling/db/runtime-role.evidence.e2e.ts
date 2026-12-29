import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  createPgMigrationExecutor,
  loadWorkspaceMigrations,
  resetDevelopmentDatabase,
  runMigrations,
} from "@acme/db";
import { z } from "zod";
import { disposableSettings } from "./disposable-postgres.ts";

const settings = disposableSettings(process.env);
const cli = fileURLToPath(new URL("./cli.ts", import.meta.url));

function runtimeRole(appUrl: string) {
  const run = spawnSync(process.execPath, [cli, "runtime-role"], {
    encoding: "utf8",
    env: { ...process.env, APP_DATABASE_URL: appUrl },
  });
  for (const secret of [new URL(appUrl).password, new URL(appUrl).host]) {
    assert.ok(!(run.stdout + run.stderr).includes(secret));
  }
  return { status: run.status, report: z.record(z.string(), z.unknown()).parse(JSON.parse(run.stdout)) };
}

void test("the pooled runtime role is restricted and the migration role is not", async () => {
  const executor = createPgMigrationExecutor(settings);
  try {
    await resetDevelopmentDatabase(executor, settings.migrationUrl, "local");
    await runMigrations(executor, await loadWorkspaceMigrations("local"), settings.migrationLock);
  } finally {
    await executor.close();
  }
  const runtime = runtimeRole(settings.appUrl);
  assert.deepEqual(runtime, {
    status: 0,
    report: {
      command: "runtime-role",
      role: new URL(settings.appUrl).username,
      restricted: true,
      attributes: { superuser: false, createRole: false, createDb: false, bypassRls: false, replication: false },
      ddl: "refused",
      ledger: "refused",
    },
  });
  const migrator = runtimeRole(settings.migrationUrl);
  assert.deepEqual(
    [migrator.status, migrator.report["restricted"], migrator.report["ddl"]],
    [1, false, "allowed"],
  );
  assert.equal(migrator.report["role"], new URL(settings.migrationUrl).username);
});
