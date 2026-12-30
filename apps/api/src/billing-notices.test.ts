import { billingCatalogFor, defaultLimits, defaultProductSettings, limitsFor } from "@acme/config";
import { createDatabase, parseAppDatabaseEnv, provisionAccount } from "@acme/db";
import { createLogger } from "@acme/logger";
import { Writable } from "node:stream";
import { expect, onTestFinished, test } from "vitest";
import { startBrevo } from "../../../tests/fakes/brevo.ts";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";
import { createBillingNotices } from "./billing-notices.ts";
import { createMemoryPublicSettingsStore } from "./public-settings-store.ts";

const baseTime = new Date("2027-02-20T09:00:00.000Z");

function captureLogger() {
  const lines: string[] = [];
  const logger = createLogger(
    new Writable({
      write(chunk: Buffer, _enc, cb) {
        lines.push(chunk.toString("utf8"));
        cb();
      },
    }),
  );
  return { lines, logger };
}

async function setup(notices = billingCatalogFor().notices) {
  const pool = await createMigratedPglitePool({ useRuntimeRole: true });
  const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
  onTestFinished(() => database.close());
  const brevo = await startBrevo();
  onTestFinished(() => brevo.close());
  const { tenantId } = await provisionAccount(pool, {
    provider: "clerk",
    subject: "user_notice_test",
    settings: {},
    now: baseTime,
  });
  const address = "owner@example.com";
  await database.withTenant(tenantId, (tx) =>
    tx.execute(
      "INSERT INTO app.billing_accounts (tenant_id, notice_address) VALUES (app.current_tenant_id(), $1)",
      [address],
    ),
  );
  const settingsStore = createMemoryPublicSettingsStore({
    ...defaultProductSettings,
    billing: { ...billingCatalogFor(), notices },
  });
  const { lines, logger } = captureLogger();
  const billingNotices = createBillingNotices({
    database,
    settingsStore,
    logger,
    email: { brevo: brevo.options, delivery: limitsFor("emailDelivery", defaultLimits) },
    now: () => baseTime,
  });
  return { database, brevo, tenantId, address, lines, billingNotices };
}

test("queues and delivers accessEnded once and keeps addresses and bodies out of logs", async () => {
  const { database, brevo, tenantId, address, lines, billingNotices } = await setup();
  const first = await database.withTenant(tenantId, (tx) =>
    billingNotices.onAccessEnded(tx, "sub_ended_1", baseTime),
  );
  const second = await database.withTenant(tenantId, (tx) =>
    billingNotices.onAccessEnded(tx, "sub_ended_1", baseTime),
  );
  expect([first, second]).toEqual([true, false]);
  await billingNotices.deliverNotices(tenantId);
  expect(brevo.outbox).toHaveLength(1);
  expect(brevo.outbox[0]?.to).toEqual([{ email: address }]);
  const serializedLogs = lines.join("");
  expect(serializedLogs).toContain("access-ended:sub_ended_1");
  expect(serializedLogs).not.toContain(address);
}, 30_000);

test("does not queue or send accessEnded when the notice is switched off", async () => {
  const notices = billingCatalogFor().notices;
  const disabled = { ...notices, accessEnded: { ...notices.accessEnded, enabled: false } };
  const { database, brevo, tenantId, billingNotices } = await setup(disabled);
  const queued = await database.withTenant(tenantId, (tx) =>
    billingNotices.onAccessEnded(tx, "sub_ended_2", baseTime),
  );
  expect(queued).toBe(false);
  await billingNotices.deliverNotices(tenantId);
  expect(brevo.outbox).toHaveLength(0);
}, 30_000);
