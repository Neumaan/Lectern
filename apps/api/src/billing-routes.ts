import { billingContract } from "@acme/api-contract";
import type { Principal, WorkspaceAuth } from "@acme/auth";
import { createCustomer, createOperations, type BillingSettings, type PlanCatalog } from "@acme/billing";
import { APP_ROUTES, billingCatalogFor } from "@acme/config";
import { getActiveConfigEnvelope, type Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { implement } from "@orpc/server";
import type { BillingNotices } from "./billing-notices.ts";
import type { ApiRequestContext } from "./error-handler.ts";
import type { PublicSettingsStore } from "./public-settings-store.ts";
import { readVerifiedAddress } from "./verified-profile.ts";

type BillingContext = ApiRequestContext & { principal: Principal; authorization: string | undefined };

type BillingRouterOptions = {
  database: Database;
  /** The tenant that owns the published settings. Without it, the API runs on its initial settings. */
  operationsTenantId: TenantId | undefined;
  settingsStore: PublicSettingsStore;
  auth?: WorkspaceAuth | undefined;
  /** Dodo and its budgets. Without them, or without a workspace to return to, the plans show and nothing sells. */
  billing?: BillingSettings | undefined;
  workspaceOrigin?: string | undefined;
  billingNotices?: BillingNotices | undefined;
};

type CatalogSource = Pick<BillingRouterOptions, "database" | "operationsTenantId" | "settingsStore">;

/** The active published version. The public copy can lag behind it while its delivery is pending. */
async function activeCatalog({
  database,
  operationsTenantId,
  settingsStore,
}: CatalogSource): Promise<PlanCatalog> {
  const active =
    operationsTenantId === undefined
      ? undefined
      : await database.withTenant(operationsTenantId, (tx) => getActiveConfigEnvelope(tx, operationsTenantId));
  const { settings, settingsVersion } = active ?? (await settingsStore.read());
  return { ...billingCatalogFor(settings), version: settingsVersion };
}

function customerFace(options: BillingRouterOptions) {
  const { database, billing, workspaceOrigin, operationsTenantId } = options;
  const now = () => new Date();
  const selling =
    billing === undefined || workspaceOrigin === undefined
      ? undefined
      : {
          dodo: billing.dodo,
          ...billing.checkout,
          returnUrl: new URL(APP_ROUTES.billing, workspaceOrigin).href,
        };
  const operations =
    billing === undefined || operationsTenantId === undefined
      ? undefined
      : createOperations({
          database,
          operationsTenantId,
          dodo: billing.dodo,
          deadlineMs: billing.purchaseSync.deadlineMs,
          now,
          graceDays: async () => (await activeCatalog(options)).graceDays ?? 0,
          ...(options.billingNotices ?? {}),
        });
  return createCustomer({
    database,
    now,
    catalog: () => activeCatalog(options),
    selling,
    syncPurchase: operations === undefined ? undefined : (target) => operations.syncPurchase(target),
    ...(options.billingNotices ?? {}),
  });
}

/** The billing procedures, mounted under the private RPC route that checks the session and its limits. */
export function createBillingRouter(options: BillingRouterOptions) {
  const os = implement(billingContract).$context<BillingContext>();
  const customer = customerFace(options);
  return os.router({
    overview: os.overview.handler(async ({ context: { principal, authorization } }) => {
      const profile = authorization === undefined ? undefined : await options.auth?.profile(authorization);
      return customer.overview(principal.tenantId, profile?.email ?? undefined);
    }),
    credits: os.credits.handler(({ input, context: { principal } }) =>
      customer.credits(principal.tenantId, input),
    ),
    checkout: {
      plan: os.checkout.plan.handler(async ({ input, context: { principal, authorization } }) => {
        const address = await readVerifiedAddress(options.auth, authorization);
        return customer.startPlanCheckout(principal.tenantId, { ...input, address });
      }),
      pack: os.checkout.pack.handler(async ({ input, context: { principal, authorization } }) => {
        const address = await readVerifiedAddress(options.auth, authorization);
        return customer.startPackCheckout(principal.tenantId, { ...input, address });
      }),
    },
    card: {
      update: os.card.update.handler(({ input, context: { principal } }) =>
        customer.updatePaymentMethod(principal.tenantId, input),
      ),
    },
    subscription: {
      cancel: os.subscription.cancel.handler(({ input, context: { principal } }) =>
        customer.cancelSubscription(principal.tenantId, input),
      ),
      undo: os.subscription.undo.handler(({ input, context: { principal } }) =>
        customer.undoCancellation(principal.tenantId, input),
      ),
    },
  });
}

/** Updates an owner's billing notice address and Dodo customer without failing the sign-in provider change. */
export function createBillingAddressSync(options: BillingRouterOptions) {
  const customer = customerFace(options);
  return (tenantId: TenantId, address: string) => customer.syncBillingAddress(tenantId, address);
}

export type BillingRouter = ReturnType<typeof createBillingRouter>;
