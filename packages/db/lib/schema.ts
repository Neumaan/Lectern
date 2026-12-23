import { bigint, jsonb, pgSchema, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const appSchema = pgSchema("app");

export const schemaMigrations = appSchema.table("schema_migrations", {
  name: text("name").primaryKey(),
  checksum: text("checksum").notNull(),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configVersions = appSchema.table(
  "config_versions",
  {
    tenantId: uuid("tenant_id").notNull(),
    version: bigint("version", { mode: "number" }).notNull(),
    schemaVersion: bigint("schema_version", { mode: "number" }).notNull(),
    payload: jsonb("payload").notNull(),
    actorId: uuid("actor_id").notNull(),
    sourceVersion: bigint("source_version", { mode: "number" }),
    reason: text("reason"),
    publishedAt: timestamp("published_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.tenantId, table.version] })],
);

export const configState = appSchema.table("config_state", {
  tenantId: uuid("tenant_id").primaryKey(),
  activeVersion: bigint("active_version", { mode: "number" }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configAudit = appSchema.table("config_audit", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull(),
  action: text("action").notNull(),
  actorId: uuid("actor_id").notNull(),
  previousVersion: bigint("previous_version", { mode: "number" }),
  resultingVersion: bigint("resulting_version", { mode: "number" }).notNull(),
  sourceVersion: bigint("source_version", { mode: "number" }),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const configReceipts = appSchema.table(
  "config_receipts",
  {
    tenantId: uuid("tenant_id").notNull(),
    operation: text("operation").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    previousVersion: bigint("previous_version", { mode: "number" }),
    resultingVersion: bigint("resulting_version", { mode: "number" }).notNull(),
    sourceVersion: bigint("source_version", { mode: "number" }),
    deliveryStatus: text("delivery_status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.tenantId, table.operation, table.idempotencyKey] })],
);

export const webhookEvents = appSchema.table(
  "webhook_events",
  {
    tenantId: uuid("tenant_id").notNull(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    payloadHash: text("payload_hash").notNull(),
    eventType: text("event_type").notNull(),
    payload: jsonb("payload").notNull(),
    status: text("status").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.tenantId, table.provider, table.eventId] })],
);
