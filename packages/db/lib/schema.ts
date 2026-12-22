import { pgSchema, text, timestamp } from "drizzle-orm/pg-core";

export const appSchema = pgSchema("app");

export const schemaMigrations = appSchema.table("schema_migrations", {
  name: text("name").primaryKey(),
  checksum: text("checksum").notNull(),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
});
