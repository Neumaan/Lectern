import { expect, onTestFinished, test } from "vitest";
import { createMigratedPglitePool } from "../../../../tests/fakes/runtime-config-harness.ts";
import { createDatabase, parseAppDatabaseEnv, provisionAccount, type TenantTransaction } from "../../index.ts";

const now = new Date("2027-01-10T09:00:00.000Z");
const insertSql = `INSERT INTO app.email_messages (tenant_id, message_key, notice, "values", next_attempt_at, created_at)
  VALUES ($1, $2, 'accessEnded', '{}', $3, $3)`;

async function setupTenants() {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  onTestFinished(() => pool.end());
  const provision = (subject: string) => provisionAccount(pool, { provider: "clerk", subject, settings: {}, now });
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  return { database, owner: await provision("user_owner"), other: await provision("user_other") };
}

test("the application role reaches only its own tenant's messages and cannot rewrite or delete them", async () => {
  const { database, owner, other } = await setupTenants();
  await database.withTenant(owner.tenantId, (tx) => tx.execute(insertSql, [owner.tenantId, "ended:1", now]));
  const keys = (tx: TenantTransaction) => tx.execute("SELECT message_key FROM app.email_messages");
  expect(await database.withTenant(owner.tenantId, keys)).toEqual([{ message_key: "ended:1" }]);
  expect(await database.withTenant(other.tenantId, keys)).toEqual([]);
  const asOther = (sql: string, values?: unknown[]) =>
    database.withTenant(other.tenantId, (tx) => tx.execute(sql, values));
  expect(await asOther("UPDATE app.email_messages SET attempts = 9 RETURNING id")).toEqual([]);
  await expect(asOther(insertSql, [owner.tenantId, "ended:2", now])).rejects.toMatchObject({ code: "42501" });
  const asOwner = (sql: string) => database.withTenant(owner.tenantId, (tx) => tx.execute(sql));
  for (const sql of ["DELETE FROM app.email_messages", "UPDATE app.email_messages SET message_key = 'x'"]) {
    await expect(asOwner(sql)).rejects.toMatchObject({ code: "42501" });
  }
}, 30_000);

test("a tenant holds one message per key, and only a settled message has a settled time", async () => {
  const { database, owner, other } = await setupTenants();
  const insert = (tenantId: typeof owner.tenantId) =>
    database.withTenant(tenantId, (tx) => tx.execute(insertSql, [tenantId, "ended:1", now]));
  await insert(owner.tenantId);
  await insert(other.tenantId);
  await expect(insert(owner.tenantId)).rejects.toMatchObject({ code: "23505" });
  const settle = database.withTenant(owner.tenantId, (tx) =>
    tx.execute("UPDATE app.email_messages SET status = 'sent'"),
  );
  await expect(settle).rejects.toMatchObject({ code: "23514" });
}, 30_000);
