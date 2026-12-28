import { localeTagSchema, themeModeSchema, timeZoneSchema, type ThemeMode } from "@acme/config";
import type { UserId } from "@acme/ids";
import { z } from "zod";
import type { TenantTransaction } from "./database.ts";

export type AccountPreferences = {
  theme: ThemeMode;
  deckLanguage: string;
  regionalLocale: string;
  timeZone: string;
  personalInstructions: string;
};

export type AccountPreferencesUpdate = {
  [K in keyof AccountPreferences]?: AccountPreferences[K] | undefined;
};

const fallbackPreferences: Readonly<AccountPreferences> = {
  theme: "system",
  deckLanguage: "en-US",
  regionalLocale: "en-US",
  timeZone: "UTC",
  personalInstructions: "",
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
    personalInstructions: z.string().parse(row["personal_instructions"]),
  };
}

export async function getAccountPreferences(
  tx: TenantTransaction,
  userId: UserId,
  defaults: AccountPreferences = { ...fallbackPreferences },
): Promise<AccountPreferences> {
  const [row] = await tx.execute(
    `SELECT theme, deck_language, regional_locale, time_zone, personal_instructions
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
    update.timeZone !== undefined ||
    update.personalInstructions !== undefined;
  if (!hasAny) return getAccountPreferences(tx, userId, defaults);
  const [row] = await tx.execute(
    `INSERT INTO app.account_preferences (tenant_id, user_id, theme, deck_language, regional_locale, time_zone, personal_instructions)
      VALUES (app.current_tenant_id(), $1, $2, $3, $4, $5, $6)
      ON CONFLICT (tenant_id, user_id) DO UPDATE SET
        theme = CASE WHEN $7 THEN EXCLUDED.theme ELSE app.account_preferences.theme END,
        deck_language = CASE WHEN $8 THEN EXCLUDED.deck_language ELSE app.account_preferences.deck_language END,
        regional_locale = CASE WHEN $9 THEN EXCLUDED.regional_locale ELSE app.account_preferences.regional_locale END,
        time_zone = CASE WHEN $10 THEN EXCLUDED.time_zone ELSE app.account_preferences.time_zone END,
        personal_instructions = CASE WHEN $11 THEN EXCLUDED.personal_instructions ELSE app.account_preferences.personal_instructions END
      RETURNING theme, deck_language, regional_locale, time_zone, personal_instructions`,
    [
      userId,
      update.theme ?? defaults.theme,
      update.deckLanguage ?? defaults.deckLanguage,
      update.regionalLocale ?? defaults.regionalLocale,
      update.timeZone ?? defaults.timeZone,
      update.personalInstructions ?? defaults.personalInstructions,
      update.theme !== undefined,
      update.deckLanguage !== undefined,
      update.regionalLocale !== undefined,
      update.timeZone !== undefined,
      update.personalInstructions !== undefined,
    ],
  );
  return parsePreferencesRow(row, defaults);
}

const displayNameRowSchema = z.object({ display_name: z.string() });

export async function getDisplayName(tx: TenantTransaction, userId: UserId): Promise<string> {
  const [row] = await tx.execute(
    `SELECT display_name
      FROM app.account_preferences
      WHERE tenant_id = app.current_tenant_id() AND user_id = $1`,
    [userId],
  );
  return row === undefined ? "" : displayNameRowSchema.parse(row).display_name;
}

export async function saveDisplayName(
  tx: TenantTransaction,
  userId: UserId,
  displayName: string,
): Promise<string> {
  const [row] = await tx.execute(
    `INSERT INTO app.account_preferences (tenant_id, user_id, display_name)
      VALUES (app.current_tenant_id(), $1, $2)
      ON CONFLICT (tenant_id, user_id) DO UPDATE SET
        display_name = EXCLUDED.display_name
      RETURNING display_name`,
    [userId, displayName],
  );
  return displayNameRowSchema.parse(row).display_name;
}

/** Seeds the display name on first provisioning without overwriting an existing value. */
export async function seedDisplayNameIfEmpty(
  tx: TenantTransaction,
  userId: UserId,
  displayName: string,
): Promise<void> {
  if (displayName.length === 0) return;
  await tx.execute(
    `INSERT INTO app.account_preferences (tenant_id, user_id, display_name)
      VALUES (app.current_tenant_id(), $1, $2)
      ON CONFLICT (tenant_id, user_id) DO UPDATE SET
        display_name = CASE
          WHEN app.account_preferences.display_name = '' THEN EXCLUDED.display_name
          ELSE app.account_preferences.display_name
        END`,
    [userId, displayName],
  );
}
