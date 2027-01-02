import { defaultProductSettings } from "@acme/config";
import { provisionAccount } from "@acme/db";
import { tenantIdSchema } from "@acme/ids";
import Fastify from "fastify";
import { expect, onTestFinished, test } from "vitest";
import { startDodo } from "../../../tests/fakes/dodo.ts";
import { attachBillingDailyTimer, createCatalogPublishedHook } from "./billing-runtime.ts";
import { createMemoryPublicSettingsStore, type PublicSettingsStore } from "./public-settings-store.ts";
import { insertStarterPlanOrder, seedDodoStarterRecords, syncDodoPayment } from "./tests/billing-helpers.ts";
import { createLogCapture, createMigratedAppDatabase } from "./tests/helpers.ts";

const operationsTenantId = tenantIdSchema.parse("0199f0c0-0000-7000-8000-000000000005");

function createCountingStore() {
  let reads = 0;
  let resolveFirstRead: (() => void) | undefined;
  const firstRead = new Promise<void>((resolve) => {
    resolveFirstRead = resolve;
  });
  const base = createMemoryPublicSettingsStore(defaultProductSettings);
  const store: PublicSettingsStore = {
    read: () => {
      reads += 1;
      resolveFirstRead?.();
      return base.read();
    },
    deliver: (envelope) => base.deliver(envelope),
  };
  return { store, firstRead, getReads: () => reads };
}

async function setupRuntimeHarness() {
  const { database, pool } = await createMigratedAppDatabase();
  const dodo = await startDodo();
  onTestFinished(() => dodo.close());
  onTestFinished(() => database.close());
  const { logs, logger } = createLogCapture();
  const counting = createCountingStore();
  return { database, pool, dodo, logs, logger, counting };
}

async function runHookFor(harness: Awaited<ReturnType<typeof setupRuntimeHarness>>) {
  const { database, dodo, logger, counting } = harness;
  const hook = createCatalogPublishedHook({
    database,
    operationsTenantId,
    store: counting.store,
    billing: dodo.billing,
    billingNotices: undefined,
    logger,
  });
  await hook();
}

test("createCatalogPublishedHook reads fallback store and completes cleanly when no tenants are due", async () => {
  const harness = await setupRuntimeHarness();
  await runHookFor(harness);
  expect(harness.counting.getReads()).toBe(0);
  expect(harness.logs).toEqual([]);
}, 30_000);

async function seedActiveBillingTenant() {
  const harness = await setupRuntimeHarness();
  const { database, pool, dodo } = harness;
  const now = new Date();
  const account = await provisionAccount(pool, {
    provider: "clerk",
    subject: "user_runtime_1",
    settings: {},
    now,
  });
  const orderId = await insertStarterPlanOrder({
    database,
    tenantId: account.tenantId,
    now,
    requestKey: "0199f0c0-0000-7000-8000-000000000911",
    sessionId: "cks_runtime_1",
    checkoutUrl: "https://test.checkout.dodopayments.com/session/cks_runtime_1",
  });
  seedDodoStarterRecords({
    dodo,
    tenantId: account.tenantId,
    orderId,
    subscriptionId: "sub_runtime_1",
    paymentId: "pay_runtime_1",
    customer: { customer_id: "cus_runtime_1", email: "runtime@example.com", name: "Runtime" },
    start: now,
    end: new Date(now.getTime() + 30 * 24 * 60 * 60_000),
  });
  await syncDodoPayment({ database, operationsTenantId, dodo, paymentId: "pay_runtime_1", now });
  return harness;
}

test("createCatalogPublishedHook reconciles an active billing tenant against published catalog", async () => {
  const harness = await seedActiveBillingTenant();
  await runHookFor(harness);
  expect(harness.counting.getReads()).toBe(1);
  expect(harness.logs).toEqual([]);
}, 30_000);

test("attachBillingDailyTimer reads settings on startup and stops cleanly on api close", async () => {
  const { database, dodo, logs, logger, counting } = await setupRuntimeHarness();
  const api = Fastify({ loggerInstance: logger });

  attachBillingDailyTimer(api, {
    database,
    operationsTenantId,
    store: counting.store,
    billing: dodo.billing,
    billingNotices: undefined,
    logger: api.log,
  });

  await counting.firstRead;
  await api.close();
  expect(counting.getReads()).toBeGreaterThanOrEqual(1);
  expect(logs).toEqual([]);
}, 30_000);
