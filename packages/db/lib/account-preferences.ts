import { localeTagSchema, themeModeSchema, timeZoneSchema, type ThemeMode } from "@acme/config";
import type { UserId } from "@acme/ids";
import type { TenantTransaction } from "./database.ts";

export type AccountPreferences = {
  theme: ThemeMode;
  deckLanguage: string;
  regionalLocale: string;
  timeZone: string;
};

export type AccountPreferencesUpdate = Partial<AccountPreferences>;

const fallbackPreferences: Readonly<AccountPreferences> = {
  theme: "system",
  deckLanguage: "en-US",
  regionalLocale: "en-US",
  timeZone: "UTC",
};

function parsePreferencesRow(
  row: Record<string, unknown> | undefined,
  defaults: AccountPreferences,
): AccountPreferences {
  if (row === undefined) return { ...defaults };
  return {
    theme: themeModeSchema.parse(row["theme"]),
    deckLanguage: localeTagSchema.parse(row["deck_language"]),
    regionalLocale: localeTagSchema.parse(row["regional_locale"]),
    timeZone: timeZoneSchema.parse(row["time_zone"]),
  };
}

export async function getAccountPreferences(
  tx: TenantTransaction,
  userId: UserId,
  defaults: AccountPreferences = { ...fallbackPreferences },
): Promise<AccountPreferences> {
  const [row] = await tx.execute(
    `SELECT theme, deck_language, regional_locale, time_zone
      FROM app.account_preferences
      WHERE tenant_id = app.current_tenant_id() AND user_id = $1`,
    [userId],
  );
  return parsePreferencesRow(row, defaults);
}

export async function saveAccountPreferences(
  tx: TenantTransaction,
  userId: UserId,
  update: AccountPreferencesUpdate,
  defaults: AccountPreferences = { ...fallbackPreferences },
): Promise<AccountPreferences> {
  const hasAny =
    update.theme !== undefined ||
    update.deckLanguage !== undefined ||
    update.regionalLocale !== undefined ||
    update.timeZone !== undefined;
  if (!hasAny) return getAccountPreferences(tx, userId, defaults);
  const [row] = await tx.execute(
    `INSERT INTO app.account_preferences (tenant_id, user_id, theme, deck_language, regional_locale, time_zone)
      VALUES (app.current_tenant_id(), $1, $2, $3, $4, $5)
      ON CONFLICT (tenant_id, user_id) DO UPDATE SET
        theme = CASE WHEN $6 THEN EXCLUDED.theme ELSE app.account_preferences.theme END,
        deck_language = CASE WHEN $7 THEN EXCLUDED.deck_language ELSE app.account_preferences.deck_language END,
        regional_locale = CASE WHEN $8 THEN EXCLUDED.regional_locale ELSE app.account_preferences.regional_locale END,
        time_zone = CASE WHEN $9 THEN EXCLUDED.time_zone ELSE app.account_preferences.time_zone END
      RETURNING theme, deck_language, regional_locale, time_zone`,
    [
      userId,
      update.theme ?? defaults.theme,
      update.deckLanguage ?? defaults.deckLanguage,
      update.regionalLocale ?? defaults.regionalLocale,
      update.timeZone ?? defaults.timeZone,
      update.theme !== undefined,
      update.deckLanguage !== undefined,
      update.regionalLocale !== undefined,
      update.timeZone !== undefined,
    ],
  );
  return parsePreferencesRow(row, defaults);
}
