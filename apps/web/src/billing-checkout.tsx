import type { CheckoutRefusal, PrivateAccountClient } from "@acme/api-contract";
import type { PublicCopy } from "@acme/config";
import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";
import { CHECKOUT_ORDER_ID_STORAGE_KEY } from "./billing-checkout-return.tsx";
import { useRestoredPage } from "./billing-focus.ts";
import { BillingProblemAlert } from "./billing-problem-alert.tsx";
import { billingOverviewQueryKey, createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";

type PlanCheckoutInput = Parameters<PrivateAccountClient["billing"]["checkout"]["plan"]>[0];
type PackCheckoutInput = Parameters<PrivateAccountClient["billing"]["checkout"]["pack"]>[0];
export type CheckoutChoice =
  | ({ kind: "plan" } & Omit<PlanCheckoutInput, "requestKey">)
  | ({ kind: "pack" } & Omit<PackCheckoutInput, "requestKey">);

function offerKeyOf(choice: CheckoutChoice): string {
  return JSON.stringify(
    choice.kind === "plan" ? ["plan", choice.planKey, choice.intervalMonths] : ["pack", choice.packKey],
  );
}

function sendCheckout(choice: CheckoutChoice, requestKey: string) {
  const client = createWorkspaceAccountClient().billing.checkout;
  return choice.kind === "plan"
    ? client.plan({ planKey: choice.planKey, intervalMonths: choice.intervalMonths, requestKey })
    : client.pack({ packKey: choice.packKey, requestKey });
}

/** Starts a checkout and leaves for its payment page. Every buy button on the page shares one checkout. */
export function useCheckout() {
  const requestKeys = useRef(new Map<string, string>());
  const { mutate, reset, ...checkout } = useMutation(
    {
      mutationFn: async (choice: CheckoutChoice): Promise<CheckoutRefusal | undefined> => {
        const offer = offerKeyOf(choice);
        // A failure can hide a checkout that did open, so the same choice repeats its key until it is refused.
        const requestKey = requestKeys.current.get(offer) ?? crypto.randomUUID();
        requestKeys.current.set(offer, requestKey);
        const result = await sendCheckout(choice, requestKey);
        if (result.status === "open") {
          window.sessionStorage.setItem(CHECKOUT_ORDER_ID_STORAGE_KEY, result.orderId);
          window.location.assign(result.url);
          return undefined;
        }
        requestKeys.current.delete(offer);
        void workspaceClient.queryClient.invalidateQueries({ queryKey: billingOverviewQueryKey });
        return result.reason;
      },
    },
    workspaceClient.queryClient,
  );
  useRestoredPage(reset);
  const refusal = checkout.data;
  return {
    start: (choice: CheckoutChoice) => mutate(choice),
    /** The choice whose payment page is opening. It stays set while the browser leaves. */
    opening: checkout.isPending || (checkout.isSuccess && refusal === undefined) ? checkout.variables : undefined,
    refusal,
    error: checkout.error,
    retry: () => {
      if (checkout.variables !== undefined) mutate(checkout.variables);
    },
  };
}

export type Checkout = ReturnType<typeof useCheckout>;

const refusalCopy = {
  sales_closed: "billingSalesClosedMessage",
  pending_purchase: "billingPendingPurchaseMessage",
  not_for_sale: "billingPlanUnavailableMessage",
  checkout_closed: "billingCheckoutClosedMessage",
  paid_access_required: "billingPaidAccessRequiredMessage",
} as const satisfies Record<CheckoutRefusal, keyof PublicCopy>;

/** Why the last checkout did not open. */
export function CheckoutProblem({ checkout, copy }: { checkout: Checkout; copy: PublicCopy }) {
  return (
    <BillingProblemAlert
      copy={copy}
      error={checkout.error}
      fallbackMessage={copy.billingCheckoutErrorMessage}
      onRetry={checkout.retry}
      refusal={checkout.refusal}
      refusalCopy={refusalCopy}
    />
  );
}
