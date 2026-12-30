import {
  createDatabase,
  parseAppDatabaseEnv,
  provisionAccount,
  type Database,
  type DatabasePool,
  type TenantTransaction,
} from "@acme/db";
import type { TenantId } from "@acme/ids";
import { afterAll, beforeAll, onTestFinished } from "vitest";
import { startDodo } from "../../../tests/fakes/dodo.ts";
import { createMigratedPglitePool } from "../../../tests/fakes/runtime-config-harness.ts";
import { createCustomer, type PlanCatalog } from "../lib/customer.ts";

const monthly = { intervalMonths: 1, usdCents: 1_500, taxIncluded: false, dodoProductId: "starter-1" };
const annual = { intervalMonths: 12, usdCents: 14_400, taxIncluded: false, dodoProductId: "starter-12" };

export const plansOf = (version = 4): PlanCatalog => ({
  version,
  newSalesAllowed: true,
  plans: [
    { key: "starter", label: "Starter", visible: true, order: 1, monthlyCredits: 300, prices: [monthly, annual] },
    { key: "hidden", label: "Hidden", visible: false, order: 2, monthlyCredits: 750, prices: [monthly] },
    {
      key: "unlinked",
      label: "Unlinked",
      visible: true,
      order: 3,
      monthlyCredits: 1_800,
      prices: [{ ...monthly, dodoProductId: undefined }],
    },
  ],
});

/** Request keys that differ only by their last digits. */
export const requestKey = (n: number) => `0199f0c0-0000-4000-8000-${String(n).padStart(12, "0")}`;

type Buyer = {
  database: Database;
  tenantId: TenantId;
  dodo: Awaited<ReturnType<typeof startDodo>>;
  /** Tells this account's Dodo references from those of other accounts in the same database. */
  label: string;
  deadlineMs: number;
};

function openBuyer({ database, tenantId, dodo, label, deadlineMs }: Buyer) {
  dodo.checkout.ids.label = label;
  const state = { catalog: plansOf() };
  const customer = createCustomer({
    database,
    now: () => dodo.checkout.clock.now,
    catalog: () => Promise.resolve(state.catalog),
    selling: {
      dodo: { ...dodo.options, deadlineMs, baseBackoffMs: 5, maxBackoffMs: 10 },
      sessionMinutes: 60,
      returnUrl: "https://app.example.test/app/billing",
    },
  });
  const address = `${label}@example.com`;
  const sessionId = (n: number) => `cks_${label}_${n}`;
  const { origin } = dodo.checkout.page;
  return {
    tenantId,
    address,
    state,
    customer,
    dodo: dodo.checkout,
    /** The result that opens the account's nth payment page. */
    page: (n: number) => ({ status: "open", url: `${origin}/session/${sessionId(n)}` }),
    customerId: (n: number) => `cus_${label}_${n}`,
    sessionId,
    session: (n: number) => dodo.checkout.sessions.get(sessionId(n))?.request,
    buy: (key: number, choice: { planKey?: string; intervalMonths?: number; address?: string } = {}) => {
      const plan = { planKey: "starter", intervalMonths: 1, address, ...choice };
      return customer.startPlanCheckout(tenantId, { requestKey: requestKey(key), ...plan });
    },
    inTenant: <T>(work: (tx: TenantTransaction) => Promise<T>) => database.withTenant(tenantId, work),
    rows: (sql: string, values: readonly unknown[] = []) =>
      database.withTenant(tenantId, (tx) => tx.execute(sql, values)),
  };
}

/**
 * Migrates one database per test file. Returns a function that opens a new account on it as the application role,
 * against its own fake Dodo. The account shares the fake's clock, which the test moves.
 */
export function checkoutAccounts() {
  let pool: DatabasePool;
  let accounts = 0;
  beforeAll(async () => {
    pool = await createMigratedPglitePool({ useRuntimeRole: true });
  }, 60_000);
  afterAll(() => pool.end());
  return async ({ deadlineMs = 5_000 } = {}) => {
    accounts += 1;
    const label = `buyer${accounts}`;
    const dodo = await startDodo();
    onTestFinished(dodo.close);
    const identity = { provider: "clerk" as const, subject: label };
    const { tenantId } = await provisionAccount(pool, { ...identity, settings: {}, now: dodo.checkout.clock.now });
    const database = createDatabase(parseAppDatabaseEnv({ APP_PROFILE: "local" }), pool);
    return openBuyer({ database, tenantId, dodo, label, deadlineMs });
  };
}
