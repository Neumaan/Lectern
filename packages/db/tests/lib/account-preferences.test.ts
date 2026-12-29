import { expect, onTestFinished, test } from "vitest";
import { createMigratedPgliteDatabase } from "../../../../tests/fakes/runtime-config-harness.ts";
import { getAccountPreferences, saveAccountPreferences, type AccountPreferences } from "../../index.ts";

const provisionedAt = new Date("2026-12-29T08:15:00.000Z");
const parisBrowser: AccountPreferences = {
  theme: "light",
  deckLanguage: "fr-FR",
  regionalLocale: "fr-FR",
  timeZone: "Europe/Paris",
  personalInstructions: "",
};

async function twoTenants() {
  const database = await createMigratedPgliteDatabase({ useRuntimeRole: true });
  onTestFinished(() => database.close());
  const provision = (subject: string) =>
    database.provisionAccount({ provider: "clerk", subject, settings: {}, now: provisionedAt });
  const owner = await provision("user_prefs_owner");
  const other = await provision("user_prefs_other");
  const storedRows = () =>
    database.withTenant(owner.tenantId, (tx) =>
      tx.execute(
        "SELECT user_id, theme, deck_language, regional_locale, time_zone, personal_instructions FROM app.account_preferences",
      ),
    );
  return { database, owner, other, storedRows };
}

test("reads the caller's defaults until a preference is saved", async () => {
  const { database, owner, storedRows } = await twoTenants();
  const unchanged = await database.withTenant(owner.tenantId, async (tx) => ({
    browser: await getAccountPreferences(tx, owner.userId, parisBrowser),
    emptySave: await saveAccountPreferences(tx, owner.userId, { theme: undefined }, parisBrowser),
  }));
  expect(unchanged).toEqual({
    browser: parisBrowser,
    emptySave: parisBrowser,
  });
  expect(await storedRows()).toEqual([]);
}, 30_000);

test("stores the defaults beside the first saved field and later updates only the fields given", async () => {
  const { database, owner, storedRows } = await twoTenants();
  const first = await database.withTenant(owner.tenantId, (tx) =>
    saveAccountPreferences(tx, owner.userId, { theme: "dark" }, parisBrowser),
  );
  expect(first).toEqual({ ...parisBrowser, theme: "dark" });
  const tokyoBrowser = { ...parisBrowser, regionalLocale: "ja-JP", timeZone: "Asia/Tokyo" };
  const second = await database.withTenant(owner.tenantId, (tx) =>
    saveAccountPreferences(
      tx,
      owner.userId,
      { deckLanguage: "de-DE", personalInstructions: "Prefer metric units.", theme: undefined },
      tokyoBrowser,
    ),
  );
  expect(second).toEqual({
    theme: "dark",
    deckLanguage: "de-DE",
    regionalLocale: "fr-FR",
    timeZone: "Europe/Paris",
    personalInstructions: "Prefer metric units.",
  });
  expect(await storedRows()).toEqual([
    {
      user_id: owner.userId,
      theme: "dark",
      deck_language: "de-DE",
      regional_locale: "fr-FR",
      time_zone: "Europe/Paris",
      personal_instructions: "Prefer metric units.",
    },
  ]);
}, 30_000);

test("row-level security hides another tenant's preferences and refuses writes for its user", async () => {
  const { database, owner, other, storedRows } = await twoTenants();
  await database.withTenant(owner.tenantId, (tx) =>
    saveAccountPreferences(tx, owner.userId, { timeZone: "America/New_York" }, parisBrowser),
  );
  const fromOther = await database.withTenant(other.tenantId, (tx) =>
    getAccountPreferences(tx, owner.userId, parisBrowser),
  );
  expect(fromOther).toEqual(parisBrowser);
  await expect(
    database.withTenant(other.tenantId, (tx) =>
      saveAccountPreferences(tx, owner.userId, { theme: "dark" }, parisBrowser),
    ),
  ).rejects.toThrow("row-level security");
  expect((await storedRows()).map(({ theme, time_zone }) => [theme, time_zone])).toEqual([
    ["light", "America/New_York"],
  ]);
}, 30_000);
