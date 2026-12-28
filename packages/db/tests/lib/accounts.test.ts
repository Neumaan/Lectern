import { ValidationFailure } from "@acme/errors";
import { tenantIdSchema, userIdSchema } from "@acme/ids";
import * as fc from "fast-check";
import { expect, onTestFinished, test } from "vitest";
import { createMigratedPglitePool } from "../../../../tests/fakes/runtime-config-harness.ts";
import {
  createDatabase,
  parseAppDatabaseEnv,
  provisionAccount,
  resolveAccount,
  type DatabasePool,
} from "../../index.ts";

const now = new Date("2026-12-01T09:30:00.000Z");
const identity = (subject: string) => ({ provider: "clerk", subject }) as const;
const provision = (pool: DatabasePool, subject: string, settings: { termsVersion?: string } = {}) =>
  provisionAccount(pool, { ...identity(subject), settings, now });

async function runtimePool() {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  onTestFinished(() => pool.end());
  return { pool, database: createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool) };
}

const asRuntime = async (pool: DatabasePool, sql: string) => (await pool.query(sql)).rows;

/** Counts every account row as the migration role, then returns the session to the runtime role. */
async function countAccounts(pool: DatabasePool) {
  await asRuntime(pool, "RESET ROLE");
  const [row] = await asRuntime(
    pool,
    `SELECT (SELECT count(*)::int FROM app.users) AS users, (SELECT count(*)::int FROM app.tenants) AS tenants,
      (SELECT count(*)::int FROM app.identity_links) AS links`,
  );
  await asRuntime(pool, "SET ROLE slides_app");
  return row;
}

test("provisions one owned tenant per subject, resolves it again and records terms only when published", async () => {
  const { pool, database } = await runtimePool();
  expect(await resolveAccount(pool, identity("user_first"))).toBeUndefined();
  const account = await provision(pool, "user_first");
  expect(userIdSchema.safeParse(account.userId).success).toBe(true);
  expect(tenantIdSchema.safeParse(account.tenantId).success).toBe(true);
  expect(await resolveAccount(pool, identity("user_first"))).toEqual(account);
  expect(await provision(pool, "user_first", { termsVersion: "2027-01" })).toEqual(account);
  const withTerms = await provision(pool, "user_terms", { termsVersion: "2027-01" });
  expect(await countAccounts(pool)).toEqual({ users: 2, tenants: 2, links: 2 });

  const ownerSql = `SELECT t.owner_user_id, u.status, u.terms_version, u.terms_accepted_at
    FROM app.tenants t JOIN app.users u ON u.id = t.owner_user_id`;
  expect(await database.withTenant(account.tenantId, (tx) => tx.execute(ownerSql))).toEqual([
    { owner_user_id: account.userId, status: "active", terms_version: null, terms_accepted_at: null },
  ]);
  expect(await database.withTenant(withTerms.tenantId, (tx) => tx.execute(ownerSql))).toEqual([
    { owner_user_id: withTerms.userId, status: "active", terms_version: "2027-01", terms_accepted_at: now },
  ]);
}, 30_000);

test("concurrent first provisioning yields exactly one user, tenant and link per subject", async () => {
  const { pool } = await runtimePool();
  const seen = new Set<string>();
  const letters = fc.array(fc.constantFrom("a", "b", "c"), { minLength: 1, maxLength: 8 });
  await fc.assert(
    fc.property(letters, async (picked) => {
      const subjects = picked.map((letter) => `user_${String(seen.size)}_${letter}`);
      const accounts = await Promise.all(subjects.map((subject) => provision(pool, subject)));
      for (const [index, subject] of subjects.entries()) {
        expect(accounts[index]).toEqual(accounts[subjects.indexOf(subject)]);
        seen.add(subject);
      }
      const total = seen.size;
      expect(await countAccounts(pool)).toEqual({ users: total, tenants: total, links: total });
    }),
    { numRuns: 15, seed: 20261228 },
  );
}, 60_000);

test("the runtime role reads only its own tenant and never reads or writes the account tables directly", async () => {
  const { pool, database } = await runtimePool();
  const first = await provision(pool, "user_a");
  const second = await provision(pool, "user_b");
  const visible = await database.withTenant(first.tenantId, async (tx) => ({
    tenants: await tx.execute("SELECT id FROM app.tenants"),
    users: await tx.execute("SELECT id FROM app.users"),
    other: await tx.execute("SELECT id FROM app.tenants WHERE id = $1", [second.tenantId]),
  }));
  expect(visible).toEqual({ tenants: [{ id: first.tenantId }], users: [{ id: first.userId }], other: [] });
  expect(await asRuntime(pool, "SELECT id FROM app.tenants")).toEqual([]);
  for (const sql of [
    "SELECT subject FROM app.identity_links",
    "INSERT INTO app.users DEFAULT VALUES",
    "UPDATE app.users SET status = 'disabled'",
  ]) {
    await expect(asRuntime(pool, sql)).rejects.toMatchObject({ code: "42501" });
  }
}, 30_000);

test("refuses an empty subject, a blank terms version and a provider without an adapter", async () => {
  const { pool } = await runtimePool();
  await expect(resolveAccount(pool, identity(""))).rejects.toBeInstanceOf(ValidationFailure);
  await expect(provision(pool, "")).rejects.toBeInstanceOf(ValidationFailure);
  await expect(provision(pool, "user_blank_terms", { termsVersion: " " })).rejects.toBeInstanceOf(
    ValidationFailure,
  );
  const unknownProvider = "SELECT * FROM app.provision_account('github', 'user_x', NULL, NULL)";
  await expect(asRuntime(pool, unknownProvider)).rejects.toMatchObject({ code: "23514" });
  expect(await countAccounts(pool)).toEqual({ users: 0, tenants: 0, links: 0 });
}, 30_000);
