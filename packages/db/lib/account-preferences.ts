import { themeModeSchema, type ThemeMode } from "@acme/config";
import type { UserId } from "@acme/ids";
import type { TenantTransaction } from "./database.ts";

export async function getAccountPreferences(tx: TenantTransaction, userId: UserId) {
  const [row] = await tx.execute(
    "SELECT theme FROM app.account_preferences WHERE tenant_id = app.current_tenant_id() AND user_id = $1",
    [userId],
  );
  return { theme: row === undefined ? ("system" as const) : themeModeSchema.parse(row["theme"]) };
}

export async function saveAccountTheme(tx: TenantTransaction, userId: UserId, theme: ThemeMode) {
  const [row] = await tx.execute(
    `INSERT INTO app.account_preferences (tenant_id, user_id, theme)
      VALUES (app.current_tenant_id(), $1, $2)
      ON CONFLICT (tenant_id, user_id) DO UPDATE SET theme = EXCLUDED.theme
      RETURNING theme`,
    [userId, theme],
  );
  return { theme: themeModeSchema.parse(row?.["theme"]) };
}
