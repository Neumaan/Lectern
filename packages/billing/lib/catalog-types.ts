type PlanPrice = {
  intervalMonths: number;
  usdCents: number;
  taxIncluded: boolean;
  dodoProductId?: string | undefined;
};

type PackOffer = {
  key: string;
  label: string;
  visible: boolean;
  order: number;
  credits: number;
  usdCents: number;
  taxIncluded: boolean;
  validDays: number;
  dodoProductId?: string | undefined;
};

/** The plans and credit packs of one published settings version. */
export type PlanCatalog = {
  version: number;
  newSalesAllowed: boolean;
  graceDays?: number | undefined;
  keptActions?: readonly ("view" | "delete" | "revoke")[] | undefined;
  plans: {
    key: string;
    label: string;
    visible: boolean;
    order: number;
    monthlyCredits: number;
    prices: PlanPrice[];
  }[];
  packs?: PackOffer[] | undefined;
};
