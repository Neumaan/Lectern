import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { startPlanChangeDodo } from "../dodo-plan-change-fake.ts";
import { makePlanChangeCatalog } from "../plan-change-catalog.ts";
import { seedPlanSubscription, type SeedSubscriptionInput } from "../plan-change-fixture.ts";

export const signupTime = new Date("2027-01-10T09:00:00.000Z");
export const changeTime = new Date("2027-01-18T09:00:00.000Z");
export const periodEnd = new Date("2027-02-10T09:00:00.000Z");
export const annualPeriodEnd = new Date("2028-01-10T09:00:00.000Z");
export const followingPeriodEnd = new Date("2027-03-10T09:00:00.000Z");
export const renewalTestCatalog = () => makePlanChangeCatalog({ version: 4 });
export const startRenewalDodo = () => startPlanChangeDodo({ strictScheduledDelete: true });

export const plusMonthly = {
  planKey: "plus" as const,
  intervalMonths: 1 as const,
  monthlyCredits: 750,
  usdCents: 2900,
  productId: "plus-1",
};

type RenewalSubOptions = Omit<
  SeedSubscriptionInput,
  | "signupTime"
  | "periodEnd"
  | "settingsVersion"
  | "remainingCredits"
  | "monthStartsAt"
  | "monthEndsAt"
  | "monthKey"
  | "paymentPrefix"
> & { periodEnd?: Date };

export const seedRenewalSub = (
  database: Pick<Database, "withTenant">,
  tenantId: TenantId,
  options: RenewalSubOptions,
) =>
  seedPlanSubscription(database, tenantId, {
    ...options,
    signupTime,
    periodEnd: options.periodEnd ?? (options.intervalMonths === 12 ? annualPeriodEnd : periodEnd),
    settingsVersion: 4,
    remainingCredits: options.monthlyCredits,
    monthStartsAt: signupTime,
    monthEndsAt: periodEnd,
    monthKey: "2027-01-10",
    paymentPrefix: "pay_renewal",
  });

export async function setupRenewalAccount(
  openAccount: (now: Date) => Promise<{ tenantId: TenantId; database: Pick<Database, "withTenant"> }>,
  sub: RenewalSubOptions = plusMonthly,
  extra?: { newId?: () => string },
) {
  const { tenantId, database } = await openAccount(signupTime);
  const seeded = await seedRenewalSub(database, tenantId, sub);
  const fake = await startRenewalDodo();
  const options = {
    database,
    now: () => changeTime,
    catalog: () => Promise.resolve(renewalTestCatalog()),
    selling: { dodo: fake.dodo },
    ...(extra?.newId !== undefined ? { newId: extra.newId } : {}),
  };
  return { tenantId, database, ...seeded, fake, options };
}
