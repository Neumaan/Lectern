import type { PrivateAccountClient } from "@acme/api-contract";
import { APP_ROUTES, defaultCheckoutPolling, type CheckoutPolling, type PublicCopy } from "@acme/config";
import { Alert, Button } from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { pendingPaymentDelay } from "./pending-payment-polling.ts";
import {
  billingCreditsQueryKey,
  billingOverviewQueryKey,
  createWorkspaceAccountClient,
  workspaceClient,
} from "./workspace-client.ts";

declare const __PUBLIC_SITE_ORIGIN__: string;
type PendingPayment = Awaited<ReturnType<PrivateAccountClient["billing"]["overview"]>>["pendingPayment"];

/** Each check runs billing sync; the cutoff changes only automatic checking. */
export function usePendingOrder(orderId: string, polling: CheckoutPolling, now: () => number = Date.now) {
  const startedAt = useRef(now());
  const [attempt, setAttempt] = useState(0);
  const query = useQuery(
    {
      queryKey: ["billing", "order-status", orderId],
      queryFn: ({ signal }) => createWorkspaceAccountClient().billing.orderStatus({ orderId }, { signal }),
    },
    workspaceClient.queryClient,
  );
  const { refetch } = query;
  useEffect(() => {
    if (query.data?.status !== "pending" || query.isFetching || query.isError) return;
    const delay = pendingPaymentDelay(polling, attempt, now() - startedAt.current);
    if (delay === false) return;
    const timer = window.setTimeout(() => {
      setAttempt((current) => current + 1);
      void refetch();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [attempt, query.data?.status, query.dataUpdatedAt, query.isFetching, query.isError, polling, now, refetch]);
  useEffect(() => {
    if (query.data?.status !== "confirmed" && query.data?.status !== "failed") return;
    void workspaceClient.queryClient.invalidateQueries({ queryKey: billingOverviewQueryKey });
    void workspaceClient.queryClient.invalidateQueries({ queryKey: billingCreditsQueryKey });
  }, [query.data?.status]);
  return query;
}

export function PaymentSupportLink({ copy }: { copy: PublicCopy }) {
  return (
    <a
      className="rounded-sm text-link hover:underline"
      href={new URL("/contact", __PUBLIC_SITE_ORIGIN__ || window.location.origin).href}
    >
      {copy.billingPaymentSupportLabel}
    </a>
  );
}

export type PendingPaymentNoticeProps = {
  copy: PublicCopy;
  pendingPayment: PendingPayment;
  polling?: CheckoutPolling;
};

function PendingOrderNotice({
  copy,
  orderId,
  polling,
}: {
  copy: PublicCopy;
  orderId: string;
  polling: CheckoutPolling;
}) {
  const query = usePendingOrder(orderId, polling);
  if (query.data !== undefined && query.data.status !== "pending") return null;
  return (
    <Alert className="my-6" title={copy.billingCheckoutReturnPendingHeading}>
      <p>{copy.billingCheckoutReturnPendingBody}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          disabled={query.isFetching}
          focusableWhenDisabled
          onClick={() => void query.refetch()}
          type="button"
        >
          {query.isFetching ? copy.billingCheckoutReturnCheckingLabel : copy.billingCheckoutReturnCheckAgainLabel}
        </Button>
        <a className="rounded-sm text-link hover:underline" href={APP_ROUTES.billing}>
          {copy.billingCheckoutReturnBackLabel}
        </a>
        {query.data?.checkoutUrl && (
          <a className="rounded-sm text-link hover:underline" href={query.data.checkoutUrl}>
            {copy.billingContinueCheckoutLabel}
          </a>
        )}
        <PaymentSupportLink copy={copy} />
      </div>
    </Alert>
  );
}

/** Uses only the authenticated overview's order, including on a new device. */
export function PendingPaymentNotice({
  copy,
  pendingPayment,
  polling = defaultCheckoutPolling,
}: PendingPaymentNoticeProps) {
  return pendingPayment?.status === "pending" ? (
    <PendingOrderNotice
      copy={copy}
      key={pendingPayment.orderId}
      orderId={pendingPayment.orderId}
      polling={polling}
    />
  ) : null;
}
