import { serviceErrorPayloadSchema, type PrivateAccountClient } from "@acme/api-contract";
import { APP_ROUTES, BILLING_SIGN_IN_PATH, formatCopy, type PublicCopy } from "@acme/config";
import { Alert, Button, buttonVariants, cn, Spinner } from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  billingCreditsQueryKey,
  billingOverviewQueryKey,
  createWorkspaceAccountClient,
  workspaceClient,
} from "./workspace-client.ts";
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
}: {
  copy: PublicCopy;
  isFetching: boolean;
  onCheckAgain: () => void;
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
        <BackToBillingLink copy={copy} outline />
      </div>
    </div>
  );
}

function ConfirmedState({ copy, data }: { copy: PublicCopy; data: OrderStatusData }) {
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

function FailedState({ copy }: { copy: PublicCopy }) {
  return (
    <div className="mt-6 grid max-w-md gap-4">
      <Alert title={copy.billingCheckoutReturnFailedHeading} variant="destructive">
        <p>{copy.billingCheckoutReturnFailedBody}</p>
      </Alert>
      <div>
        <BackToBillingLink copy={copy} />
      </div>
    </div>
  );
}

function OrderStatusContent({ orderId, copy }: { orderId: string; copy: PublicCopy }) {
  const query = useQuery(
    {
      queryKey: ["billing", "order-status", orderId],
      queryFn: ({ signal }) => createWorkspaceAccountClient().billing.orderStatus({ orderId }, { signal }),
    },
    workspaceClient.queryClient,
  );
  useEffect(() => {
    if (query.data?.status === "confirmed") {
      void workspaceClient.queryClient.invalidateQueries({ queryKey: billingOverviewQueryKey });
      void workspaceClient.queryClient.invalidateQueries({ queryKey: billingCreditsQueryKey });
    }
  }, [query.data?.status]);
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
  if (query.data.status === "failed") return <FailedState copy={copy} />;
  return <PendingState copy={copy} isFetching={query.isFetching} onCheckAgain={() => void query.refetch()} />;
}

/**
 * Return destination after Dodo checkout. Strips all query parameters immediately on mount (because Dodo appends
 * details including the customer's email) and never trusts URL parameters to grant access or identify an order.
 */
export function BillingCheckoutReturnPage() {
  const {
    content: { copy },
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
        <OrderStatusContent copy={copy} orderId={orderId} />
      )}
    </WorkspaceScreen>
  );
}
