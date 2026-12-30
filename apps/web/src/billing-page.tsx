import type { PrivateAccountClient } from "@acme/api-contract";
import {
  APP_ROUTES,
  BILLING_SIGN_IN_PATH,
  formatCopy,
  formatCurrency,
  formatNumber,
  type PublicCopy,
  type PublicLocalization,
} from "@acme/config";
import { Card, CardContent, Spinner } from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const billingPage = createLazyRoute(APP_ROUTES.billing)({ component: BillingPage });
type Plan = Awaited<ReturnType<PrivateAccountClient["billing"]["overview"]>>["plans"][number];

function intervalLabel(copy: PublicCopy, months: number, localization: PublicLocalization) {
  if (months === 1) return copy.billingMonthlyLabel;
  if (months === 12) return copy.billingAnnualLabel;
  return formatCopy(copy.billingIntervalLabel, { months: formatNumber(months, localization) });
}

type PlanCopy = { copy: PublicCopy; localization: PublicLocalization };

function PlanCard({ plan, copy, localization }: PlanCopy & { plan: Plan }) {
  // The catalog stores US cents, whatever currency the published localization names.
  const usd = { ...localization, currency: "USD" };
  return (
    <Card className="h-full">
      <CardContent>
        <h2 className="text-xl font-semibold text-foreground">{plan.label}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {formatCopy(copy.billingMonthlyCredits, { credits: formatNumber(plan.monthlyCredits, localization) })}
        </p>
        <dl className="mt-5 space-y-4">
          {plan.prices.map(({ intervalMonths, usdCents, taxIncluded }) => (
            <div key={intervalMonths}>
              <dt className="text-sm text-muted-foreground">
                {intervalLabel(copy, intervalMonths, localization)}
              </dt>
              <dd className="text-sm">
                <span className="text-xl font-semibold tabular-nums">{formatCurrency(usdCents, usd)}</span>{" "}
                {taxIncluded ? copy.taxIncludedLabel : copy.plusTaxLabel}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function Plans({ plans, copy, localization }: PlanCopy & { plans: Plan[] }) {
  if (plans.length === 0) return <output>{copy.billingEmptyMessage}</output>;
  return (
    <>
      <p>{copy.billingIntro}</p>
      <ul className="my-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => (
          <li className="min-w-0 wrap-anywhere" key={plan.key}>
            <PlanCard copy={copy} localization={localization} plan={plan} />
          </li>
        ))}
      </ul>
      <p className="text-sm">{copy.billingRefundRule}</p>
    </>
  );
}

export function BillingPage() {
  const {
    content: { copy },
    screen,
  } = useRuntimeShell();
  const overview = useQuery(
    {
      queryKey: ["billing", "overview"],
      queryFn: ({ signal }) => createWorkspaceAccountClient().billing.overview({}, { signal }),
    },
    workspaceClient.queryClient,
  );
  return (
    <WorkspaceScreen {...screen} heading={copy.billingHeading} wide>
      {overview.isPending && <Spinner />}
      {overview.isError && (
        <AccountErrorAlert
          copy={copy}
          error={overview.error}
          fallbackMessage={copy.billingLoadErrorMessage}
          onRetry={() => void overview.refetch()}
          signInHref={BILLING_SIGN_IN_PATH}
        />
      )}
      {overview.isSuccess && <Plans plans={overview.data.plans} copy={copy} localization={screen.localization} />}
    </WorkspaceScreen>
  );
}
