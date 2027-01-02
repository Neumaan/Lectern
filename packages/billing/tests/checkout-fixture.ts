import type { Database, TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { onTestFinished } from "vitest";
import { startDodo } from "../../../tests/fakes/dodo.ts";
import { createCustomer, type PlanCatalog } from "../index.ts";
import { provisionedAccounts } from "./account-fixture.ts";

const nonEmptyStringMatcher = {
  asymmetricMatch: (value: unknown): boolean => typeof value === "string" && value.length > 0,
  toString: () => "NonEmptyString",
};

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

/** What a test asks of the fake Dodo by path, such as `/customers`. */
function pathControls({ changes, refusals }: Buyer["dodo"]["checkout"]) {
  return {
    /** The distinct request keys Dodo has seen on a path. */
    sentKeys: (path: string) => new Set(changes.filter((change) => change.path === path).map(({ key }) => key)),
    /** Runs the work while Dodo answers every change on a path with this status. */
    whileRefused: async <T>(path: string, status: number, work: () => Promise<T>) => {
      refusals.set(path, status);
      try {
        return await work();
      } finally {
        refusals.delete(path);
      }
    },
  };
}

function buyerIdentity(dodo: Buyer["dodo"], label: string) {
  const sessionId = (n: number) => `cks_${label}_${n}`;
  const { origin } = dodo.checkout.page;
  return {
    customerId: (n: number) => `cus_${label}_${n}`,
    sessionId,
    session: (n: number) => dodo.checkout.sessions.get(sessionId(n))?.request,
    page: (n: number) => ({
      status: "open",
      url: `${origin}/session/${sessionId(n)}`,
      orderId: nonEmptyStringMatcher,
    }),
  };
}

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
  const controls = pathControls(dodo.checkout);
  const buy = (key: number, choice: { planKey?: string; intervalMonths?: number; address?: string } = {}) =>
    customer.startPlanCheckout(tenantId, {
      requestKey: requestKey(key),
      planKey: "starter",
      intervalMonths: 1,
      address,
      ...choice,
    });
  return {
    tenantId,
    address,
    state,
    label,
    database,
    customer,
    dodo: dodo.checkout,
    ...controls,
    ...buyerIdentity(dodo, label),
    buy,
    inTenant: <T>(work: (tx: TenantTransaction) => Promise<T>) => database.withTenant(tenantId, work),
    rows: (sql: string, values: readonly unknown[] = []) =>
      database.withTenant(tenantId, (tx) => tx.execute(sql, values)),
    failCustomerCreate: () => controls.whileRefused("/customers", 500, () => buy(1)),
  };
}

/**
 * Returns a function that opens a new account in this file's database, against its own fake Dodo. The account shares
 * the fake's clock, which the test moves.
 */
export function checkoutAccounts() {
  const addAccount = provisionedAccounts();
  return async ({ deadlineMs = 5_000 } = {}) => {
    const dodo = await startDodo();
    onTestFinished(dodo.close);
    return openBuyer({ ...(await addAccount(dodo.checkout.clock.now)), dodo, deadlineMs });
  };
}
