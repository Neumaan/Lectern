import { expect, test } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";
import {
  appSchema,
  configAudit,
  configReceipts,
  configState,
  configVersions,
  schemaMigrations,
  webhookEvents,
} from "../../index.ts";

test("defines app.schema_migrations in the app schema with required non-null columns", () => {
  const config = getTableConfig(schemaMigrations);
  expect(appSchema.schemaName).toBe("app");
  expect(config.schema).toBe("app");
  expect(config.name).toBe("schema_migrations");
  expect(config.columns.map((column) => column.name)).toEqual(["name", "checksum", "applied_at"]);
  expect(config.columns.every((column) => column.notNull || column.primary)).toBe(true);
});

test("defines runtime configuration and webhook tables in the app schema", () => {
  const names = [configVersions, configState, configAudit, configReceipts, webhookEvents].map(
    (table) => getTableConfig(table).name,
  );
  expect(names).toEqual(["config_versions", "config_state", "config_audit", "config_receipts", "webhook_events"]);
});
