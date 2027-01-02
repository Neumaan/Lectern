import { tenantIdSchema } from "@acme/ids";
import { provisionedAccounts } from "../account-fixture.ts";
import { seedBillingOrder } from "../billing-test-seed.ts";
import { createOpsClockEnv, defaultOpsTenantId, putDodoPurchase } from "../dodo-records-fixture.ts";
import type { startDodo } from "../../../../tests/fakes/dodo.ts";

export { defaultOpsTenantId };
export const baseTime = new Date("2027-01-10T09:00:00.000Z");
const periodEnd = "2027-02-10T09:00:00.000Z";
const openAccount = provisionedAccounts();

type SyncOrderOpts =
  | number
  | {
      kind?: "plan" | "pack" | "upgrade";
      offerKey?: string;
      intervalMonths?: number | null;
      validDays?: number | null;
      usdCents?: number;
      credits?: number;
      productId?: string;
      createdAt?: Date;
    };

export async function setupSyncEnv() {
  const { tenantId, database } = await openAccount(baseTime);
  const env = await createOpsClockEnv(database, baseTime);
  const seedOrder = (ownerId: string, requestKey: string, opts: SyncOrderOpts = 300) => {
    const config = typeof opts === "number" ? { credits: opts } : opts;
    return seedBillingOrder(database, tenantIdSchema.parse(ownerId), {
      requestKey,
      ...config,
      createdAt: config.createdAt ?? baseTime,
    });
  };
  return { tenantId, database, ...env, seedOrder };
}

export function seedPurchase(
  dodo: Awaited<ReturnType<typeof startDodo>>,
  ids: { orderId: string; tenantId: string; subId: string; payId: string },
) {
  putDodoPurchase(dodo, { ...ids, start: baseTime, end: new Date(periodEnd) });
}
