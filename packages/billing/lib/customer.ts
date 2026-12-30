import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { refused, startCheckout, type CheckoutOptions, type CheckoutResult } from "./checkout.ts";
import type { Offer } from "./orders.ts";

type PlanPrice = {
  intervalMonths: number;
  usdCents: number;
  taxIncluded: boolean;
  dodoProductId?: string | undefined;
};

/** The plans of one published settings version. */
export type PlanCatalog = {
  version: number;
  newSalesAllowed: boolean;
  plans: {
    key: string;
    label: string;
    visible: boolean;
    order: number;
    monthlyCredits: number;
    prices: PlanPrice[];
  }[];
};

export type CustomerOptions = {
  database: Pick<Database, "withTenant">;
  now: () => Date;
  /** The catalog of the active published settings version. */
  catalog: () => Promise<PlanCatalog>;
  /** What a checkout needs. Without it the plans still show, and nothing can be bought. */
  selling: Pick<CheckoutOptions, "dodo" | "returnUrl" | "sessionMinutes"> | undefined;
};

export type PlanChoice = {
  /** Unique per purchase. Repeating it returns the same checkout. */
  requestKey: string;
  planKey: string;
  intervalMonths: number;
  /** The owner's verified sign-in address, which becomes the Dodo customer's address. */
  address: string;
};

function planOffer(catalog: PlanCatalog, { planKey, intervalMonths }: PlanChoice): Offer | undefined {
  const plan = catalog.plans.find((item) => item.key === planKey && item.visible);
  const price = plan?.prices.find((item) => item.intervalMonths === intervalMonths);
  if (plan === undefined || price?.dodoProductId === undefined) return undefined;
  return {
    kind: "plan",
    key: plan.key,
    intervalMonths,
    usdCents: price.usdCents,
    taxIncluded: price.taxIncluded,
    credits: plan.monthlyCredits,
    productId: price.dodoProductId,
    settingsVersion: catalog.version,
  };
}

/** Names each field a customer may see, so product IDs, provider cost and margin stay on the server. */
function visiblePlans({ plans }: PlanCatalog) {
  return plans
    .filter((plan) => plan.visible)
    .toSorted((a, b) => a.order - b.order)
    .map(({ key, label, monthlyCredits, prices }) => ({
      key,
      label,
      monthlyCredits,
      prices: prices.map(({ intervalMonths, usdCents, taxIncluded, dodoProductId }) => ({
        intervalMonths,
        usdCents,
        taxIncluded,
        forSale: dodoProductId !== undefined,
      })),
    }));
}

/** What an account owner can see and change about their own billing. */
export function createCustomer(options: CustomerOptions) {
  const { database, now, selling } = options;
  return {
    /** The plans on offer. `salesOpen` is false while nothing can be bought. */
    async overview() {
      const catalog = await options.catalog();
      return { salesOpen: selling !== undefined && catalog.newSalesAllowed, plans: visiblePlans(catalog) };
    },
    /** Records what is offered and answers Dodo's payment page for it. It throws when Dodo cannot be reached. */
    async startPlanCheckout(tenantId: TenantId, choice: PlanChoice): Promise<CheckoutResult> {
      const catalog = await options.catalog();
      if (selling === undefined || !catalog.newSalesAllowed) return refused("sales_closed");
      const { requestKey, address, planKey, intervalMonths } = choice;
      return startCheckout({ database, now, ...selling }, tenantId, {
        requestKey,
        address,
        chosen: { kind: "plan", key: planKey, intervalMonths },
        offer: planOffer(catalog, choice),
      });
    },
  };
}
