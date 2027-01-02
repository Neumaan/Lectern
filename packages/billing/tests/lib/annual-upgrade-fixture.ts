import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { readWallet } from "../../index.ts";
import { startPlanChangeDodo } from "../dodo-plan-change-fake.ts";
import { makePlanChangeCatalog } from "../plan-change-catalog.ts";
import { seedPlanSubscription } from "../plan-change-fixture.ts";

export const signupTime = new Date("2027-01-10T09:00:00.000Z");
export const monthOneStart = new Date("2027-02-10T09:00:00.000Z");
export const monthTwoStart = new Date("2027-03-10T09:00:00.000Z");
export const annualRenewalEnd = new Date("2028-01-10T09:00:00.000Z");

const annualTestCatalog = (newSalesAllowed = true) =>
  makePlanChangeCatalog({ version: 3, newSalesAllowed, includeHidden: false });

type AnnualStarterSeed = {
  signupTime?: Date;
  remainingCredits: number;
  monthStartsAt: Date;
  monthEndsAt: Date;
  monthKey: string;
  cancelAtPeriodEnd?: boolean;
  periodEnd?: Date;
  dodoStatus?: string;
  renewalFailed?: boolean;
};

const seedAnnualStarter = (
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  options: AnnualStarterSeed,
) =>
  seedPlanSubscription(database, tenantId, {
    ...options,
    signupTime: options.signupTime ?? signupTime,
    periodEnd: options.periodEnd ?? annualRenewalEnd,
    planKey: "starter",
    intervalMonths: 12,
    monthlyCredits: 300,
    usdCents: 14400,
    productId: "starter-12",
    settingsVersion: 3,
    requestKey: "0199f0c0-0000-7000-8000-000000000020",
    subDodoIdPrefix: "sub_ann",
    paymentPrefix: "pay_ann_init",
  });

export const startAnnualDodo = (
  subscriptionId: string,
  options?: { previousBillingDate?: Date; nextBillingDate?: Date; chargedAt?: Date },
) =>
  startPlanChangeDodo({
    initialSub: {
      subscriptionId,
      productId: "starter-12",
      previousBillingDate: options?.previousBillingDate ?? signupTime,
      nextBillingDate: options?.nextBillingDate ?? annualRenewalEnd,
    },
    defaultPreview: {
      total_amount: 14520,
      tax: 1320,
      currency: "USD",
      next_billing_date: (options?.nextBillingDate ?? annualRenewalEnd).toISOString(),
    },
    defaultChangeMode: {
      kind: "succeed",
      paymentId: `pay_annual_upg_${subscriptionId}`,
      totalCents: 14520,
      taxCents: 1320,
      chargedAt: options?.chargedAt ?? monthOneStart,
    },
  });

export async function setupAnnualUpgradeAccount(
  openAccount: (now: Date) => Promise<{ tenantId: TenantId; database: Pick<Database, "withTenant"> }>,
  input: {
    seed?: Partial<AnnualStarterSeed>;
    now?: Date;
    salesOpen?: boolean;
    dodoOpts?: Parameters<typeof startAnnualDodo>[1];
  } = {},
) {
  const createdAt = input.seed?.signupTime ?? signupTime;
  const { tenantId, database } = await openAccount(createdAt);
  const { subDodoId } = await seedAnnualStarter(database, tenantId, {
    remainingCredits: 200,
    monthStartsAt: monthOneStart,
    monthEndsAt: monthTwoStart,
    monthKey: "2027-02-10",
    ...input.seed,
  });
  const fake = await startAnnualDodo(subDodoId, input.dodoOpts);
  const at = input.now ?? monthOneStart;
  const options = {
    database,
    now: () => at,
    catalog: () => Promise.resolve(annualTestCatalog(input.salesOpen ?? true)),
    selling: { dodo: fake.dodo },
  };
  return { tenantId, database, subDodoId, fake, options };
}

export async function readWalletBatches(database: Pick<Database, "withTenant">, tenantId: TenantId, at: Date) {
  const wallet = await database.withTenant(tenantId, (tx) => readWallet(tx, at));
  return {
    available: wallet.available,
    batches: wallet.batches.map((b) => ({
      source: b.source,
      remaining: b.remaining,
      expiresAt: b.expiresAt.toISOString(),
    })),
  };
}
