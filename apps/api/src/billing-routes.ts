import { billingContract } from "@acme/api-contract";
import type { Principal } from "@acme/auth";
import { billingCatalogFor } from "@acme/config";
import { getActiveConfigEnvelope, type Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { implement } from "@orpc/server";
import type { ApiRequestContext } from "./error-handler.ts";
import type { PublicSettingsStore } from "./public-settings-store.ts";

type BillingContext = ApiRequestContext & { principal: Principal };

type BillingRouterOptions = {
  database: Database;
  /** The tenant that owns the published settings. Without it, the API runs on its initial settings. */
  operationsTenantId: TenantId | undefined;
  settingsStore: PublicSettingsStore;
};

/** The active published version. The public copy can lag behind it while its delivery is pending. */
async function activeCatalog({ database, operationsTenantId, settingsStore }: BillingRouterOptions) {
  const active =
    operationsTenantId === undefined
      ? undefined
      : await database.withTenant(operationsTenantId, (tx) => getActiveConfigEnvelope(tx, operationsTenantId));
  return billingCatalogFor((active ?? (await settingsStore.read())).settings);
}

/** Names each field a customer may see, so product IDs, provider cost and margin stay on the server. */
function visiblePlans({ plans }: Awaited<ReturnType<typeof activeCatalog>>) {
  return plans
    .filter((plan) => plan.visible)
    .toSorted((a, b) => a.order - b.order)
    .map(({ key, label, monthlyCredits, prices }) => ({
      key,
      label,
      monthlyCredits,
      prices: prices.map(({ intervalMonths, usdCents, taxIncluded }) => ({
        intervalMonths,
        usdCents,
        taxIncluded,
      })),
    }));
}

/** The billing procedures, mounted under the private RPC route that checks the session and its limits. */
export function createBillingRouter(options: BillingRouterOptions) {
  const os = implement(billingContract).$context<BillingContext>();
  return os.router({
    overview: os.overview.handler(async () => ({ plans: visiblePlans(await activeCatalog(options)) })),
  });
}

export type BillingRouter = ReturnType<typeof createBillingRouter>;
