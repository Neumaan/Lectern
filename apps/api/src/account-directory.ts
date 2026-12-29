import type { AccountDirectory } from "@acme/auth";
import { displayNameMaxLengthFor } from "@acme/config";
import { seedDisplayNameIfEmpty, type Database } from "@acme/db";
import type { PublicSettingsStore } from "./public-settings-store.ts";

export function createAccountDirectory(
  database: Database,
  store: PublicSettingsStore,
  now: () => Date = () => new Date(),
): AccountDirectory {
  return {
    resolve: (identity) => database.resolveAccount(identity),
    async provision(identity) {
      const { settings } = await store.read();
      return database.provisionAccount({ ...identity, settings, now: now() });
    },
    async seedDisplayName(account, displayName) {
      const { settings } = await store.read();
      const maxLength = displayNameMaxLengthFor(settings);
      const bounded = displayName.trim().slice(0, maxLength).trim();
      if (bounded.length === 0) return;
      await database.withTenant(account.tenantId, (tx) => seedDisplayNameIfEmpty(tx, account.userId, bounded));
    },
  };
}
