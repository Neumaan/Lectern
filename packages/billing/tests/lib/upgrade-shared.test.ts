import { expect, test } from "vitest";
import { previewMonthlyUpgrade, startMonthlyUpgrade } from "../../index.ts";
import { provisionedAccounts } from "../account-fixture.ts";
import { startPlanChangeDodo } from "../dodo-plan-change-fake.ts";
import { makePlanChangeCatalog } from "../plan-change-catalog.ts";

const openAccount = provisionedAccounts();
const signupTime = new Date("2027-01-10T09:00:00.000Z");
const plusMonthly = { planKey: "plus", intervalMonths: 1 } as const;
const requestKey = "0199f0c0-0000-7000-8000-000000000901";

async function runSalesClosedCase(mode: "closed_catalog" | "no_selling") {
  const { tenantId, database } = await openAccount(signupTime);
  const fake = mode === "closed_catalog" ? await startPlanChangeDodo() : undefined;
  const options = {
    database,
    now: () => signupTime,
    catalog: () =>
      Promise.resolve(makePlanChangeCatalog({ version: 3, newSalesAllowed: mode !== "closed_catalog" })),
    selling: fake === undefined ? undefined : { dodo: fake.dodo },
  };
  const preview = await previewMonthlyUpgrade(options, tenantId, plusMonthly);
  const started = await startMonthlyUpgrade(options, tenantId, { requestKey, ...plusMonthly });
  const orders = await database.withTenant(tenantId, (tx) => tx.execute("SELECT id FROM app.billing_orders"));
  return { preview, started, requestCount: fake?.requests.length ?? 0, orderCount: orders.length };
}

test.each(["closed_catalog", "no_selling"] as const)(
  "monthly upgrade returns sales_closed for %s without calling Dodo or creating orders",
  async (mode) => {
    const result = await runSalesClosedCase(mode);
    expect(result).toEqual({
      preview: { status: "refused", reason: "sales_closed" },
      started: { status: "refused", reason: "sales_closed" },
      requestCount: 0,
      orderCount: 0,
    });
  },
  30_000,
);
