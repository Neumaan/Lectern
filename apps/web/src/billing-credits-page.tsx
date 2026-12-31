import { APP_ROUTES, BILLING_SIGN_IN_PATH, type PublicCopy, type UiLabels } from "@acme/config";
import { Spinner } from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { useState } from "react";
import { BatchesSection, CreditsSummary, HistorySection } from "./billing-credits-sections.tsx";
import { billingCreditsQueryKey, createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const billingCreditsPage = createLazyRoute(APP_ROUTES.billingCredits)({ component: BillingCreditsPage });

const historyPageSize = 25;

function useCreditsQuery(before: string | undefined) {
  return useQuery(
    {
      queryKey: [...billingCreditsQueryKey, before ?? "first"],
      queryFn: ({ signal }) =>
        createWorkspaceAccountClient().billing.credits(
          before === undefined ? { limit: historyPageSize } : { limit: historyPageSize, before },
          { signal },
        ),
    },
    workspaceClient.queryClient,
  );
}

type BodyProps = {
  copy: PublicCopy;
  uiLabels: UiLabels;
  localization: ReturnType<typeof useRuntimeShell>["screen"]["localization"];
};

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
