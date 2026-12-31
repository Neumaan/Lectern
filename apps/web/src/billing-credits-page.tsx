import { defaultHistoryPageSize } from "@acme/api-contract";
import { APP_ROUTES, BILLING_SIGN_IN_PATH, type PublicCopy, type UiLabels } from "@acme/config";
import { Alert, Spinner } from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { useId, useState } from "react";
import { CheckoutProblem, useCheckout } from "./billing-checkout.tsx";
import { BatchesSection, CreditsSummary, HistorySection } from "./billing-credits-sections.tsx";
import { CreditPacksSection } from "./billing-packs.tsx";
import {
  billingCreditsQueryKey,
  billingOverviewQueryKey,
  createWorkspaceAccountClient,
  workspaceClient,
} from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const billingCreditsPage = createLazyRoute(APP_ROUTES.billingCredits)({ component: BillingCreditsPage });

function useCreditsQuery(before: string | undefined) {
  return useQuery(
    {
      queryKey: [...billingCreditsQueryKey, before ?? "first"],
      queryFn: ({ signal }) =>
        createWorkspaceAccountClient().billing.credits(
          before === undefined ? { limit: defaultHistoryPageSize } : { limit: defaultHistoryPageSize, before },
          { signal },
        ),
    },
    workspaceClient.queryClient,
  );
}

function useOverviewQuery() {
  return useQuery(
    {
      queryKey: billingOverviewQueryKey,
      queryFn: ({ signal }) => createWorkspaceAccountClient().billing.overview({}, { signal }),
    },
    workspaceClient.queryClient,
  );
}

type BodyProps = {
  copy: PublicCopy;
  uiLabels: UiLabels;
  localization: ReturnType<typeof useRuntimeShell>["screen"]["localization"];
};

function CreditsPacksBlock({
  copy,
  localization,
  hasPaidAccess,
}: Pick<BodyProps, "copy" | "localization"> & { hasPaidAccess: boolean }) {
  const overview = useOverviewQuery();
  const checkout = useCheckout();
  const refundRuleId = useId();
  const [nowMs] = useState(() => Date.now());
  if (!overview.isSuccess || overview.data.packs.length === 0) return null;
  const { salesOpen, packs } = overview.data;
  const salesNotice = !salesOpen && checkout.refusal === undefined;
  return (
    <div className="mt-8">
      <CheckoutProblem checkout={checkout} copy={copy} />
      {checkout.opening && <output className="sr-only">{copy.billingCheckoutPending}</output>}
      {salesNotice && <Alert className="mb-4" title={copy.billingSalesClosedMessage} />}
      <CreditPacksSection
        checkout={checkout}
        copy={copy}
        hasPaidAccess={hasPaidAccess}
        localization={localization}
        nowMs={nowMs}
        packs={packs}
        refundRuleId={refundRuleId}
        salesOpen={salesOpen}
        showRefundRule
      />
    </div>
  );
}

function CreditsBody({ copy, uiLabels, localization }: BodyProps) {
  const [cursors, setCursors] = useState<Array<string | undefined>>([undefined]);
  const credits = useCreditsQuery(cursors.at(-1));
  if (credits.isPending) return <Spinner />;
  if (credits.isError) {
    return (
      <AccountErrorAlert
        copy={copy}
        error={credits.error}
        fallbackMessage={copy.billingCreditsLoadErrorMessage}
        onRetry={() => void credits.refetch()}
        signInHref={BILLING_SIGN_IN_PATH}
      />
    );
  }
  const onNext = (cursor: string) => setCursors((current) => [...current, cursor]);
  const onPrevious = () => setCursors((current) => (current.length > 1 ? current.slice(0, -1) : current));
  return (
    <>
      <CreditsSummary copy={copy} data={credits.data} localization={localization} />
      <BatchesSection batches={credits.data.batches} copy={copy} localization={localization} />
      <HistorySection
        copy={copy}
        hasPrevious={cursors.length > 1}
        history={credits.data.history}
        isFetching={credits.isFetching}
        localization={localization}
        onNext={onNext}
        onPrevious={onPrevious}
        uiLabels={uiLabels}
      />
      <CreditsPacksBlock
        copy={copy}
        hasPaidAccess={credits.data.subscription?.paidAccess === true}
        localization={localization}
      />
    </>
  );
}

export function BillingCreditsPage() {
  const {
    content: { copy, uiLabels },
    screen,
  } = useRuntimeShell();
  return (
    <WorkspaceScreen {...screen} heading={copy.billingCreditsHeading} wide>
      <p>{copy.billingCreditsIntro}</p>
      <p className="mt-2 text-sm">
        <a
          className="rounded-sm font-medium text-link hover:text-link-hover hover:underline"
          href={APP_ROUTES.billing}
        >
          {copy.billingCreditsBackLabel}
        </a>
      </p>
      <div className="mt-6">
        <CreditsBody copy={copy} localization={screen.localization} uiLabels={uiLabels} />
      </div>
    </WorkspaceScreen>
  );
}
