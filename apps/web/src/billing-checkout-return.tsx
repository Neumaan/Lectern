import { serviceErrorPayloadSchema, type PrivateAccountClient } from "@acme/api-contract";
import {
  APP_ROUTES,
  BILLING_SIGN_IN_PATH,
  defaultCheckoutPolling,
  formatCopy,
  type CheckoutPolling,
  type PublicCopy,
} from "@acme/config";
import { Alert, Button, buttonVariants, cn, Spinner } from "@acme/ui";
import { createLazyRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { reportFallback } from "./bounded-read.ts";
import { PaymentSupportLink, usePendingOrder } from "./pending-payment-notice.tsx";
import { createWorkspaceAccountClient } from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const CHECKOUT_ORDER_ID_STORAGE_KEY = "billing.checkoutOrderId";

export const billingCheckoutReturnPage = createLazyRoute(APP_ROUTES.billingCheckoutReturn)({
  component: BillingCheckoutReturnPage,
});

type OrderStatusData = Awaited<ReturnType<PrivateAccountClient["billing"]["orderStatus"]>>;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

function readStoredOrderId(): string | undefined {
  const value = window.sessionStorage.getItem(CHECKOUT_ORDER_ID_STORAGE_KEY);
  return value !== null && uuidPattern.test(value) ? value : undefined;
}

function isNotFoundError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code: unknown = Reflect.get(error, "code");
  if (Reflect.get(error, "status") === 404 || code === "NOT_FOUND") return true;
  const candidate: unknown = "data" in error ? (error.data ?? error) : error;
  const parsed = serviceErrorPayloadSchema.safeParse(candidate);
  return parsed.success && parsed.data.code === "NOT_FOUND";
}

function confirmedBody(copy: PublicCopy, data: OrderStatusData): string {
  if (data.kind === "pack" && data.packKey !== undefined) {
    return formatCopy(copy.billingCheckoutReturnConfirmedPackBody, { pack: data.packKey });
  }
  if ((data.kind === "plan" || data.kind === "upgrade") && data.planKey !== undefined) {
    return formatCopy(copy.billingCheckoutReturnConfirmedPlanBody, { plan: data.planKey });
  }
  return copy.billingCheckoutReturnConfirmedFallbackBody;
}

function BackToBillingLink({ copy, outline = false }: { copy: PublicCopy; outline?: boolean }) {
  return (
    <a className={cn(buttonVariants({ variant: outline ? "outline" : "default" }))} href={APP_ROUTES.billing}>
      {copy.billingCheckoutReturnBackLabel}
    </a>
  );
}

function NotFoundState({ copy }: { copy: PublicCopy }) {
  return (
    <div className="mt-6 grid max-w-md gap-4">
      <Alert title={copy.billingCheckoutReturnNotFoundHeading} variant="destructive">
        <p>{copy.billingCheckoutReturnNotFoundBody}</p>
      </Alert>
      <div>
        <BackToBillingLink copy={copy} />
      </div>
    </div>
  );
}

function PendingState({
  copy,
  isFetching,
  onCheckAgain,
  checkoutUrl,
}: {
  copy: PublicCopy;
  isFetching: boolean;
  onCheckAgain: () => void;
  checkoutUrl?: string;
}) {
  return (
    <div className="mt-6 grid max-w-md gap-4">
      <Alert title={copy.billingCheckoutReturnPendingHeading}>
        <p>{copy.billingCheckoutReturnPendingBody}</p>
      </Alert>
      <div className="flex flex-wrap gap-3">
        <Button disabled={isFetching} focusableWhenDisabled onClick={onCheckAgain} type="button">
          {isFetching ? copy.billingCheckoutReturnCheckingLabel : copy.billingCheckoutReturnCheckAgainLabel}
        </Button>
        {checkoutUrl && (
          <a className={cn(buttonVariants({ variant: "outline" }))} href={checkoutUrl}>
            {copy.billingContinueCheckoutLabel}
          </a>
        )}
        <BackToBillingLink copy={copy} outline />
        <PaymentSupportLink copy={copy} />
      </div>
    </div>
  );
}

function ConfirmedState({ copy, data }: { copy: PublicCopy; data: OrderStatusData }) {
  useEffect(() => {
    if (data.kind !== "plan") return;
    let active = true;
    const claim = async () => {
      try {
        const result = await createWorkspaceAccountClient().billing.claimFirstCreation({
          orderId: data.orderId,
        });
        if (active && result.claimed) window.location.replace(APP_ROUTES.create);
      } catch (error) {
        reportFallback(
          `First creation redirect skipped: ${error instanceof Error ? error.message : "unknown error"}.`,
        );
      }
    };
    void claim();
    return () => {
      active = false;
    };
  }, [data.kind, data.orderId]);
  return (
    <div className="mt-6 grid max-w-md gap-4">
      <Alert title={copy.billingCheckoutReturnConfirmedHeading}>
        <p>{confirmedBody(copy, data)}</p>
      </Alert>
      <div>
        <BackToBillingLink copy={copy} />
      </div>
    </div>
  );
}

const failureReasonCopy = {
  failed: "billingCheckoutFailedReason",
  cancelled: "billingCheckoutCancelledReason",
  expired: "billingCheckoutExpiredReason",
} as const satisfies Record<NonNullable<OrderStatusData["failureReason"]>, keyof PublicCopy>;

function FailedState({ copy, data }: { copy: PublicCopy; data: OrderStatusData }) {
  return (
    <div className="mt-6 grid max-w-md gap-4">
      <Alert title={copy.billingCheckoutReturnFailedHeading} variant="destructive">
        <p>{copy.billingCheckoutReturnFailedBody}</p>
        {data.failureReason && <p>{copy[failureReasonCopy[data.failureReason]]}</p>}
        {data.priceChanged && <p>{copy.billingCheckoutPriceChangedMessage}</p>}
      </Alert>
      <div className="flex flex-wrap items-center gap-3">
        <a
          className={cn(buttonVariants())}
          href={
            data.kind === "plan"
              ? `/onboarding/choose?recoveryOrder=${encodeURIComponent(data.orderId)}`
              : APP_ROUTES.billing
          }
        >
          {copy.billingRetryCheckoutLabel}
        </a>
        <a className={cn(buttonVariants({ variant: "outline" }))} href={APP_ROUTES.workspace}>
          {copy.billingChangePlanLabel}
        </a>
        <BackToBillingLink copy={copy} outline />
        <PaymentSupportLink copy={copy} />
      </div>
    </div>
  );
}

function OrderStatusContent({
  orderId,
  copy,
  polling,
}: {
  orderId: string;
  copy: PublicCopy;
  polling: CheckoutPolling;
}) {
  const query = usePendingOrder(orderId, polling);
  if (query.isPending) return <Spinner />;
  if (query.isError) {
    if (isNotFoundError(query.error)) return <NotFoundState copy={copy} />;
    return (
      <AccountErrorAlert
        copy={copy}
        error={query.error}
        fallbackMessage={copy.billingCheckoutReturnLoadErrorMessage}
        onRetry={() => void query.refetch()}
        signInHref={BILLING_SIGN_IN_PATH}
      />
    );
  }
  if (query.data.status === "confirmed") return <ConfirmedState copy={copy} data={query.data} />;
  if (query.data.status === "failed") return <FailedState copy={copy} data={query.data} />;
  return (
    <PendingState
      copy={copy}
      isFetching={query.isFetching}
      onCheckAgain={() => void query.refetch()}
      {...(query.data.checkoutUrl ? { checkoutUrl: query.data.checkoutUrl } : {})}
    />
  );
}

/**
 * Return destination after Dodo checkout. Strips all query parameters immediately on mount (because Dodo appends
 * details including the customer's email) and never trusts URL parameters to grant access or identify an order.
 */
export function BillingCheckoutReturnPage() {
  const {
    content: { copy, checkoutPolling },
    screen,
  } = useRuntimeShell();
  const [orderId] = useState<string | undefined>(() => readStoredOrderId());
  useEffect(() => {
    if (window.location.search !== "" || window.location.hash !== "") {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);
  return (
    <WorkspaceScreen {...screen} heading={copy.billingCheckoutReturnHeading}>
      {orderId === undefined ? (
        <NotFoundState copy={copy} />
      ) : (
        <OrderStatusContent copy={copy} orderId={orderId} polling={checkoutPolling ?? defaultCheckoutPolling} />
      )}
    </WorkspaceScreen>
  );
}
