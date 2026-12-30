import type { PrivateAccountClient } from "@acme/api-contract";
import { APP_ROUTES, formatCopy, type PublicCopy } from "@acme/config";
import { Card, CardContent, Spinner } from "@acme/ui";
import { useQuery } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const billingPage = createLazyRoute(APP_ROUTES.billing)({ component: BillingPage });
type Plan = Awaited<ReturnType<PrivateAccountClient["billing"]["overview"]>>["plans"][number];

function intervalLabel(copy: PublicCopy, months: number, locale: string) {
  if (months === 1) return copy.billingMonthlyLabel;
  if (months === 12) return copy.billingAnnualLabel;
  return formatCopy(copy.billingIntervalLabel, { months: months.toLocaleString(locale) });
}

function Plans({ plans, copy, locale }: { plans: Plan[]; copy: PublicCopy; locale: string }) {
  if (plans.length === 0) return <output>{copy.billingEmptyMessage}</output>;
  const usd = new Intl.NumberFormat(locale, { style: "currency", currency: "USD" });
  return (
    <>
      <p>{copy.billingIntro}</p>
      <ul className="my-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => (
          <li className="min-w-0 wrap-anywhere" key={plan.key}>
            <Card className="h-full">
              <CardContent>
                <h2 className="text-xl font-semibold text-foreground">{plan.label}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {formatCopy(copy.billingMonthlyCredits, { credits: plan.monthlyCredits.toLocaleString(locale) })}
                </p>
                <dl className="mt-5 space-y-4">
                  {plan.prices.map(({ intervalMonths, usdCents, taxIncluded }) => (
                    <div key={intervalMonths}>
                      <dt className="text-sm text-muted-foreground">
                        {intervalLabel(copy, intervalMonths, locale)}
                      </dt>
                      <dd className="text-sm">
                        <span className="text-xl font-semibold tabular-nums">{usd.format(`${usdCents}E-2`)}</span>{" "}
                        {taxIncluded ? copy.taxIncludedLabel : copy.plusTaxLabel}
                      </dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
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
        />
      )}
      {overview.isSuccess && <Plans plans={overview.data.plans} copy={copy} locale={screen.localization.locale} />}
    </WorkspaceScreen>
  );
}
