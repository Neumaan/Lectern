import type { AccountDirectory } from "@acme/auth";
import type { Database } from "@acme/db";
import type { PublicSettingsStore } from "./public-settings-store.ts";

export function createAccountDirectory(database: Database, store: PublicSettingsStore): AccountDirectory {
  return {
    resolve: (identity) => database.resolveAccount(identity),
    async provision(identity) {
      const { settings } = await store.read();
      return database.provisionAccount({ ...identity, settings, now: new Date() });
    },
  };
}
