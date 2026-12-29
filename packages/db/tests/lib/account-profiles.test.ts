import { expect, onTestFinished, test } from "vitest";
import { createMigratedPglitePool } from "../../../../tests/fakes/runtime-config-harness.ts";
import {
  createDatabase,
  getAccountPreferences,
  getDisplayName,
  parseAppDatabaseEnv,
  provisionAccount,
  saveDisplayName,
  seedDisplayNameIfEmpty,
} from "../../index.ts";

const now = new Date("2026-12-28T09:30:00.000Z");

const browserDefaults = {
  theme: "dark" as const,
  deckLanguage: "en-US",
  regionalLocale: "fr-FR",
  timeZone: "Europe/Paris",
  personalInstructions: "",
};

async function setupAccounts() {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  onTestFinished(() => pool.end());
  const db = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  const first = await provisionAccount(pool, { provider: "clerk", subject: "user_one", settings: {}, now });
  const second = await provisionAccount(pool, { provider: "clerk", subject: "user_two", settings: {}, now });
  return { db, first, second };
}

test("seeding or saving display name leaves app.account_preferences empty so browser defaults apply", async () => {
  const { db, first } = await setupAccounts();
  await db.withTenant(first.tenantId, (tx) => seedDisplayNameIfEmpty(tx, first.userId, "Ada Lovelace"));
  const afterSeed = await db.withTenant(first.tenantId, async (tx) => ({
    name: await getDisplayName(tx, first.userId),
    rows: await tx.execute("SELECT 1 FROM app.account_preferences WHERE user_id = $1", [first.userId]),
    preferences: await getAccountPreferences(tx, first.userId, browserDefaults),
  }));
  expect(afterSeed).toEqual({ name: "Ada Lovelace", rows: [], preferences: browserDefaults });

  await db.withTenant(first.tenantId, (tx) => seedDisplayNameIfEmpty(tx, first.userId, "Ignored Name"));
  expect(await db.withTenant(first.tenantId, (tx) => getDisplayName(tx, first.userId))).toBe("Ada Lovelace");

  const saved = await db.withTenant(first.tenantId, (tx) => saveDisplayName(tx, first.userId, "Ada Byron"));
  const afterSave = await db.withTenant(first.tenantId, async (tx) => ({
    rows: await tx.execute("SELECT 1 FROM app.account_preferences WHERE user_id = $1", [first.userId]),
    preferences: await getAccountPreferences(tx, first.userId, browserDefaults),
  }));
  expect(saved).toBe("Ada Byron");
  expect(afterSave).toEqual({ rows: [], preferences: browserDefaults });
}, 30_000);

test("isolates app.account_profiles rows by tenant under the runtime role", async () => {
  const { db, first, second } = await setupAccounts();
  await db.withTenant(first.tenantId, (tx) => saveDisplayName(tx, first.userId, "First User"));
  expect(await db.withTenant(second.tenantId, (tx) => getDisplayName(tx, first.userId))).toBe("");
  expect(await db.withTenant(second.tenantId, (tx) => getDisplayName(tx, second.userId))).toBe("");
}, 30_000);

test("reads existing display names after upgrading and preserves an explicit clear", async () => {
  const { db, first, second } = await setupAccounts();
  await db.withTenant(first.tenantId, (tx) =>
    tx.execute("INSERT INTO app.account_preferences (tenant_id, user_id, display_name) VALUES ($1, $2, $3)", [
      first.tenantId,
      first.userId,
      "Ada Lovelace",
    ]),
  );
  const read = () => db.withTenant(first.tenantId, (tx) => getDisplayName(tx, first.userId));
  await db.withTenant(first.tenantId, (tx) => seedDisplayNameIfEmpty(tx, first.userId, "New Google Name"));
  expect(await read()).toBe("Ada Lovelace");
  expect(await db.withTenant(second.tenantId, (tx) => getDisplayName(tx, first.userId))).toBe("");
  await db.withTenant(first.tenantId, (tx) => saveDisplayName(tx, first.userId, ""));
  await db.withTenant(first.tenantId, (tx) => seedDisplayNameIfEmpty(tx, first.userId, "New Google Name"));
  expect(await read()).toBe("");
}, 30_000);
