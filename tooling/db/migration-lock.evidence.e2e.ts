import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  createPgMigrationExecutor,
  loadWorkspaceMigrations,
  MigrationLockTimeoutFailure,
  resetDevelopmentDatabase,
  runMigrations,
  type Migration,
  type MigrationExecutor,
} from "@acme/db";
import { z } from "zod";
import { disposableSettings } from "./disposable-postgres.ts";

const settings = disposableSettings(process.env);
const migratedReport = z.object({ role: z.string(), applied: z.array(z.string()), skipped: z.number() });
const cli = fileURLToPath(new URL("./cli.ts", import.meta.url));
const migratorRole = new URL(settings.migrationUrl).username;
const migration = (name: string, sql: string): Migration => ({
  name,
  sql,
  checksum: `sha-${name}`,
  concurrently: false,
});

// Without serialization the second runner reads an empty ledger and fails on CREATE TABLE.
const onceOnly = [
  migration("0001_once_probe.sql", "CREATE TABLE app.once_probe (n int NOT NULL); SELECT pg_sleep(0.5);"),
  migration("0002_once_insert.sql", "INSERT INTO app.once_probe VALUES (1);"),
];

async function withExecutors<T>(count: number, work: (executors: MigrationExecutor[]) => Promise<T>) {
  const executors = Array.from({ length: count }, () => createPgMigrationExecutor(settings));
  try {
    const [first] = executors;
    if (first === undefined) throw new Error("No executor");
    await resetDevelopmentDatabase(first, settings.migrationUrl, "local");
    return await work(executors);
  } finally {
    await Promise.all(executors.map((executor) => executor.close()));
  }
}

const recordedNames = async (executor: MigrationExecutor) =>
  (await executor.query<{ name: string }>("SELECT name FROM app.schema_migrations ORDER BY name")).map(
    (row) => row.name,
  );

const holdLock = (executor: MigrationExecutor) =>
  executor.inTransaction("SELECT pg_advisory_lock($1)", [settings.migrationLock.key]);

function runCli(env: NodeJS.ProcessEnv = {}) {
  return new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(process.execPath, [cli, "migrate"], { env: { ...process.env, ...env } });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}

function assertSanitized(output: string) {
  const url = new URL(settings.migrationUrl);
  for (const secret of [url.password, url.host, settings.migrationUrl]) assert.ok(!output.includes(secret));
}

void test("two concurrent runners apply each migration exactly once", async () => {
  await withExecutors(3, async ([first, second, observer]) => {
    if (first === undefined || second === undefined || observer === undefined) throw new Error("No executor");
    const results = await Promise.all([
      runMigrations(first, onceOnly, settings.migrationLock),
      runMigrations(second, onceOnly, settings.migrationLock),
    ]);
    const names = onceOnly.map(({ name }) => name);
    assert.deepEqual(
      results.map((result) => result.applied).sort((left, right) => right.length - left.length),
      [names, []],
    );
    assert.deepEqual(await recordedNames(observer), names);
    assert.deepEqual(await observer.query("SELECT count(*)::int AS rows FROM app.once_probe"), [{ rows: 1 }]);
  });
});

void test("two concurrent CLI runs share the work and each reports its role and versions", async () => {
  await withExecutors(1, async () => {
    const runs = await Promise.all([runCli(), runCli()]);
    const reports = runs.map((run) => {
      assert.equal(run.status, 0, run.stderr);
      assertSanitized(run.stdout + run.stderr);
      return migratedReport.parse(JSON.parse(run.stdout));
    });
    const [applying, skipping] = reports.sort((left, right) => right.applied.length - left.applied.length);
    assert.equal(applying?.role, migratorRole);
    const names = (await loadWorkspaceMigrations("local")).map(({ name }) => name);
    assert.deepEqual([applying?.applied, applying?.skipped], [names, 0]);
    assert.deepEqual([skipping?.applied, skipping?.skipped], [[], names.length]);
  });
});

void test("a runner that waits past the lock timeout applies nothing", async () => {
  await withExecutors(2, async ([holder, waiter]) => {
    if (holder === undefined || waiter === undefined) throw new Error("No executor");
    await holdLock(holder);
    await assert.rejects(
      runMigrations(waiter, onceOnly, { ...settings.migrationLock, timeoutMs: 200 }),
      (error) => error instanceof MigrationLockTimeoutFailure && error.timeoutMs === 200,
    );
    assert.deepEqual(await holder.query("SELECT to_regclass('app.once_probe')::text AS rel"), [{ rel: null }]);
    const cliRun = await runCli({ MIGRATION_LOCK_TIMEOUT_MS: "300" });
    assert.equal(cliRun.status, 1);
    assert.deepEqual(JSON.parse(cliRun.stdout), {
      command: "migrate",
      role: migratorRole,
      outcome: "lock_timeout",
      applied: [],
      timeoutMs: 300,
    });
  });
});

const earlier = [
  "0001_app_schema.sql",
  "0002_runtime_settings.sql",
  "0002_tenant_fixture.sql",
  "0003_tenant_fixture_index.concurrent.sql",
];

const conflictingWebhookTable = `
  CREATE TABLE app.webhook_events (tenant_id uuid);
  ALTER TABLE app.webhook_events ENABLE ROW LEVEL SECURITY;
  CREATE POLICY tenant_isolation ON app.webhook_events USING (true);
`;

// The release runs its next step only when `db:migrate` exits 0, as a shell `&&` chain does.
function runReleaseChain(marker: string) {
  const deployStep = `"${process.execPath}" -e "require('node:fs').writeFileSync(process.env.RELEASE_MARKER, '')"`;
  return spawnSync(`"${process.execPath}" "${cli}" migrate && ${deployStep}`, {
    shell: true,
    encoding: "utf8",
    env: { ...process.env, RELEASE_MARKER: marker },
  });
}

const retryApplied = [
  "0003_webhook_events.sql",
  "0004_accounts.sql",
  "0005_staff_grants.sql",
  "0006_account_preferences.sql",
  "0007_clerk_account_status.sql",
  "0008_account_preferences_locale.sql",
  "0009_account_preferences_instructions.sql",
  "0010_account_profile_display_name.sql",
  "0011_account_profiles.sql",
  "0012_credit_ledger.sql",
  "0013_email_messages.sql",
  "0014_billing_orders.sql",
  "0015_subscriptions.sql",
  "0016_plan_changes.sql",
  "0017_billing_runs.sql",
  "0018_billing_report.sql",
  "0019_validate_billing_report.sql",
];

/** Fails the release on a conflicting table, retries after removing it, and returns the final ledger. */
async function failReleaseThenRetry(executor: MigrationExecutor, marker: string) {
  await executor.inTransaction(conflictingWebhookTable);
  const release = runReleaseChain(marker);
  assert.equal(release.status, 1);
  assert.equal(existsSync(marker), false);
  assertSanitized(release.stdout + release.stderr);
  assert.deepEqual(JSON.parse(release.stdout), {
    command: "migrate",
    role: migratorRole,
    outcome: "failed",
    failed: "0003_webhook_events.sql",
    applied: earlier,
    sqlState: "42710",
  });
  assert.deepEqual(await recordedNames(executor), earlier);

  await executor.inTransaction("DROP TABLE app.webhook_events");
  const retry = await runCli();
  assert.equal(retry.status, 0, retry.stderr);
  assert.deepEqual(JSON.parse(retry.stdout), {
    command: "migrate",
    role: migratorRole,
    outcome: "migrated",
    applied: retryApplied,
    skipped: 4,
  });
  return recordedNames(executor);
}

void test("a failed migration exits non-zero, stops the dependent release step and keeps the ledger consistent", async () => {
  const folder = mkdtempSync(join(tmpdir(), "slides-release-step-"));
  const marker = join(folder, "deployed");
  try {
    await withExecutors(1, async ([executor]) => {
      if (executor === undefined) throw new Error("No executor");
      assert.deepEqual(await failReleaseThenRetry(executor, marker), [...earlier, ...retryApplied]);
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
