import type { Database, TenantTransaction } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { z } from "zod";
import { reconcilePriceChangeForTenant, type DodoSettings, type PriceChangingEmailPayload } from "../../index.ts";
import { queueEmailRow, readEmailRows } from "../billing-test-seed.ts";
import { startPlanChangeDodo } from "../dodo-plan-change-fake.ts";
import { makePlanChangeCatalog, type CatalogOverrides } from "../plan-change-catalog.ts";
import { seedPlanSubscription, type SeedSubscriptionInput } from "../plan-change-fixture.ts";

export const signupTime = new Date("2027-01-10T09:00:00.000Z");
export const checkTime = new Date("2027-01-18T09:00:00.000Z");
export const periodEnd = new Date("2027-02-10T09:00:00.000Z");
export const annualPeriodEnd = new Date("2028-01-10T09:00:00.000Z");
export const followingPeriodEnd = new Date("2027-03-10T09:00:00.000Z");

export const plusMonthly = {
  planKey: "plus" as const,
  intervalMonths: 1 as const,
  monthlyCredits: 750,
  usdCents: 2900,
  productId: "plus-1",
};

export const makePriceCatalog = (overrides: CatalogOverrides = {}) =>
  makePlanChangeCatalog({ version: overrides.version ?? 5, hiddenLabel: "Legacy", hiddenOrder: 3, ...overrides });

export const startPriceChangeDodo = () => startPlanChangeDodo({ strictScheduledDelete: true });

function queuePriceEmail(tx: TenantTransaction, payload: PriceChangingEmailPayload, at: Date): Promise<boolean> {
  return queueEmailRow(tx, { key: payload.key, notice: "termsChanging", values: payload.values }, at);
}

const storedEmailSchema = z.object({
  message_key: z.string(),
  notice: z.string(),
  values: z.object({
    subscriptionId: z.string(),
    planKey: z.string(),
    intervalMonths: z.number(),
    renewalDate: z.string(),
    oldUsdCents: z.number(),
    oldTaxIncluded: z.boolean(),
    oldMonthlyCredits: z.number(),
    newUsdCents: z.number(),
    newTaxIncluded: z.boolean(),
    newMonthlyCredits: z.number(),
  }),
});

export async function readQueuedEmails(database: Pick<Database, "withTenant">, tenantId: TenantId) {
  const rows = await readEmailRows(database, tenantId);
  return rows.map((row) => storedEmailSchema.parse(row));
}

type PriceSubOptions = Omit<
  SeedSubscriptionInput,
  "signupTime" | "periodEnd" | "settingsVersion" | "requestKey" | "paymentPrefix"
> & { periodEnd?: Date };

export const seedPriceSub = (
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  options: PriceSubOptions,
) =>
  seedPlanSubscription(database, tenantId, {
    ...options,
    signupTime,
    periodEnd: options.periodEnd ?? (options.intervalMonths === 12 ? annualPeriodEnd : periodEnd),
    settingsVersion: 4,
    requestKey: "0199f0d0-0000-7000-8000-000000000010",
    paymentPrefix: "pay_price",
  });

export const pendingPlanChangeIds = (database: Pick<Database, "withTenant">, tenantId: TenantId) =>
  database.withTenant(tenantId, (tx) => tx.execute("SELECT id FROM app.pending_plan_changes"));

export function reconcileAt(
  deps: {
    database: Pick<Database, "withTenant">;
    dodo: DodoSettings;
    catalog: ReturnType<typeof makePriceCatalog>;
    at?: Date;
    newId?: () => string;
  },
  tenantId: TenantId,
) {
  const at = deps.at ?? checkTime;
  return reconcilePriceChangeForTenant(
    {
      database: deps.database,
      now: () => at,
      catalog: () => Promise.resolve(deps.catalog),
      selling: { dodo: deps.dodo },
      ...(deps.newId !== undefined ? { newId: deps.newId } : {}),
      queuePriceChangingEmail: (tx, payload) => queuePriceEmail(tx, payload, at),
    },
    tenantId,
  );
}
