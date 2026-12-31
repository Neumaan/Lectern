import type { CheckoutRefusal, PrivateAccountClient } from "@acme/api-contract";
import { BILLING_SIGN_IN_PATH, type PublicCopy } from "@acme/config";
import { Alert } from "@acme/ui";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { billingOverviewQueryKey, createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";

type PlanCheckoutInput = Parameters<PrivateAccountClient["billing"]["checkout"]["plan"]>[0];
type PackCheckoutInput = Parameters<PrivateAccountClient["billing"]["checkout"]["pack"]>[0];
export type CheckoutChoice =
  | ({ kind: "plan" } & Omit<PlanCheckoutInput, "requestKey">)
  | ({ kind: "pack" } & Omit<PackCheckoutInput, "requestKey">);

/** The browser can restore a page as it was left, with its buttons still waiting for the payment page. */
function useRestoredPage(unlock: () => void) {
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) unlock();
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [unlock]);
}

function offerKeyOf(choice: CheckoutChoice): string {
  return choice.kind === "plan" ? `plan ${choice.planKey} ${choice.intervalMonths}` : `pack ${choice.packKey}`;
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
  not_for_sale: "billingPlanUnavailableMessage",
  checkout_closed: "billingCheckoutClosedMessage",
  paid_access_required: "billingPaidAccessRequiredMessage",
} as const satisfies Record<CheckoutRefusal, keyof PublicCopy>;

/** Brings the reason into view, because the button that caused it can be far down the page. */
function focusReason(node: HTMLElement | null) {
  node?.focus();
}

/** Why the last checkout did not open. */
export function CheckoutProblem({ checkout, copy }: { checkout: Checkout; copy: PublicCopy }) {
  const { error, refusal, retry } = checkout;
  if (error === null && refusal === undefined) return null;
  return (
    <div className="mb-6" ref={focusReason} tabIndex={-1}>
      {refusal === undefined ? (
        <AccountErrorAlert
          copy={copy}
          error={error}
          fallbackMessage={copy.billingCheckoutErrorMessage}
          onRetry={retry}
          signInHref={BILLING_SIGN_IN_PATH}
        />
      ) : (
        <Alert className="mt-6" title={copy[refusalCopy[refusal]]} variant="destructive" />
      )}
    </div>
  );
}
