import type { PrivateAccountClient } from "@acme/api-contract";
import {
  APP_ROUTES,
  REMEMBERED_CHOICES_PATH,
  defaultOnboardingCopy,
  rememberedChoicesSchema,
  type RememberedChoices,
} from "@acme/config";
import { safeFetch } from "@acme/http";
import { Alert } from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { keptActionsText } from "./billing-subscription.tsx";
import { OnboardingPlanSelection } from "./onboarding-plan-selection.tsx";
import { PendingPaymentNotice } from "./pending-payment-notice.tsx";
import { billingOverviewQueryKey, createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";
import { useRuntimeShell } from "./workspace-screen.tsx";

declare const __SIGN_IN_HANDOFF_DEADLINE_MS__: number;

async function loadRemembered(signal: AbortSignal) {
  const result = await safeFetch(new URL(REMEMBERED_CHOICES_PATH, window.location.origin).href, {
    schema: rememberedChoicesSchema,
    signal,
    deadlineMs: __SIGN_IN_HANDOFF_DEADLINE_MS__,
    maxAttempts: 1,
  });
  if (result.isErr()) throw new Error(`Remembered choices unavailable (${result.error.code}).`);
  return result.value;
}

function ChoiceNotices({ remembered }: { remembered: RememberedChoices }) {
  const { content } = useRuntimeShell();
  const labels = content.onboardingCopy ?? defaultOnboardingCopy;
  const messages = {
    plan: labels.planUnavailableMessage,
    interval: labels.intervalUnavailableMessage,
    template: labels.templateUnavailableMessage,
    example: labels.exampleUnavailableMessage,
  };
  return (
    <>
      {remembered.expired && <Alert className="mt-5" title={labels.expiredMessage} />}
      {remembered.unavailable.map((choice) => (
        <Alert className="mt-5" key={choice} title={messages[choice]} />
      ))}
    </>
  );
}

function UnfinishedBriefLink() {
  const { content } = useRuntimeShell();
  const brief = useQuery(
    {
      queryKey: ["onboarding", "brief"],
      queryFn: ({ signal }) => createWorkspaceAccountClient().account.brief.get({}, { signal }),
    },
    workspaceClient.queryClient,
  );
  if (brief.isError)
    return (
      <AccountErrorAlert
        copy={content.copy}
        error={brief.error}
        fallbackMessage={content.copy.billingLoadErrorMessage}
        onRetry={() => void brief.refetch()}
      />
    );
  return brief.data?.brief ? (
    <a className="block text-link underline" href={APP_ROUTES.create}>
      {(content.onboardingCopy ?? defaultOnboardingCopy).continueBriefLabel}
    </a>
  ) : null;
}

type Overview = Awaited<ReturnType<PrivateAccountClient["billing"]["overview"]>>;

function PaidDashboardActions({ remembered }: { remembered: RememberedChoices }) {
  const { content } = useRuntimeShell();
  const labels = content.onboardingCopy ?? defaultOnboardingCopy;
  return (
    <section className="mt-6 space-y-4">
      <a
        className="inline-flex rounded-md bg-primary px-5 py-3 font-medium text-primary-foreground"
        href={APP_ROUTES.create}
      >
        {labels.createLabel}
      </a>
      {remembered.choices.template && (
        <a className="block text-link underline" href={APP_ROUTES.create}>
          {labels.continueTemplateLabel}
        </a>
      )}
      <UnfinishedBriefLink />
    </section>
  );
}

function DashboardBody({ overview, remembered }: { overview: Overview; remembered: RememberedChoices }) {
  const { content, screen } = useRuntimeShell();
  const { copy } = content;
  const labels = content.onboardingCopy ?? defaultOnboardingCopy;
  const { subscription, pendingPayment } = overview;
  if (subscription?.paidAccess === true) return <PaidDashboardActions remembered={remembered} />;
  return (
    <>
      {subscription && (
        <Alert className="mt-5" title={copy.billingEndedHeading}>
          {keptActionsText(copy, subscription.keptActions)}
        </Alert>
      )}
      {!pendingPayment && (
        <OnboardingPlanSelection
          key={JSON.stringify(remembered)}
          overview={overview}
          remembered={remembered}
          copy={copy}
          labels={labels}
          localization={screen.localization}
        />
      )}
    </>
  );
}

function useDashboardQueries() {
  const overview = useQuery(
    {
      queryKey: billingOverviewQueryKey,
      queryFn: ({ signal }) => createWorkspaceAccountClient().billing.overview({}, { signal }),
    },
    workspaceClient.queryClient,
  );
  const remembered = useQuery(
    { queryKey: ["onboarding", "choices"], queryFn: ({ signal }) => loadRemembered(signal) },
    workspaceClient.queryClient,
  );
  return { overview, remembered };
}

function DashboardLoadState({ overview, remembered }: ReturnType<typeof useDashboardQueries>) {
  const { content } = useRuntimeShell();
  const labels = content.onboardingCopy ?? defaultOnboardingCopy;
  if (overview.isPending || remembered.isPending)
    return (
      <p className="mt-6" aria-live="polite" aria-busy="true">
        {content.uiLabels.loading}
      </p>
    );
  const failed = overview.isError
    ? { error: overview.error, fallback: content.copy.billingLoadErrorMessage, retry: overview.refetch }
    : remembered.isError
      ? { error: remembered.error, fallback: labels.choicesErrorMessage, retry: remembered.refetch }
      : undefined;
  if (!failed) return null;
  return (
    <AccountErrorAlert
      copy={content.copy}
      error={failed.error}
      fallbackMessage={failed.fallback}
      onRetry={() => void failed.retry()}
    />
  );
}

/** Account state chooses between first purchase, retained access and the returning subscriber dashboard. */
export function WorkspaceDashboard() {
  const { content } = useRuntimeShell();
  const { overview, remembered } = useDashboardQueries();
  if (overview.isPending || remembered.isPending || overview.isError || remembered.isError) {
    return <DashboardLoadState overview={overview} remembered={remembered} />;
  }
  return (
    <>
      <ChoiceNotices remembered={remembered.data} />
      <PendingPaymentNotice
        copy={content.copy}
        pendingPayment={overview.data.pendingPayment}
        {...(content.checkoutPolling ? { polling: content.checkoutPolling } : {})}
      />
      <DashboardBody overview={overview.data} remembered={remembered.data} />
    </>
  );
}
