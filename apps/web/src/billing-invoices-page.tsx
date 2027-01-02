import { defaultHistoryPageSize, type PrivateAccountClient } from "@acme/api-contract";
import {
  APP_ROUTES,
  BILLING_SIGN_IN_PATH,
  formatCopy,
  formatCurrency,
  formatDateTime,
  type PublicCopy,
  type PublicLocalization,
} from "@acme/config";
import {
  Alert,
  Badge,
  Button,
  buttonVariants,
  cn,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@acme/ui";
import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import { createLazyRoute } from "@tanstack/react-router";
import { useId } from "react";
import { intervalLabel } from "./billing-change-shared.tsx";
import { createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";

export const billingInvoicesPage = createLazyRoute(APP_ROUTES.billingInvoices)({
  component: BillingInvoicesPage,
});

const billingInvoicesQueryKey = ["billing", "invoices"] as const;
const billingInvoicePdfPrefix = "/private/billing/invoices";

type InvoicesPageData = Awaited<ReturnType<PrivateAccountClient["billing"]["invoices"]>>;
type InvoiceEntry = InvoicesPageData["entries"][number];
type CopyLoc = { copy: PublicCopy; localization: PublicLocalization };

function invoicePdfHref(paymentId: string): string {
  return `${billingInvoicePdfPrefix}/${encodeURIComponent(paymentId)}/pdf`;
}

function itemLabel(copy: PublicCopy, item: InvoiceEntry["item"], localization: PublicLocalization): string {
  if (item.kind === "pack") {
    return formatCopy(copy.billingInvoicesItemPackLabel, { pack: item.key });
  }
  const interval = intervalLabel(copy, item.intervalMonths ?? 1, localization);
  if (item.kind === "upgrade") {
    return formatCopy(copy.billingInvoicesItemUpgradeLabel, { plan: item.key, interval });
  }
  return formatCopy(copy.billingInvoicesItemPlanLabel, { plan: item.key, interval });
}

function statusLabel(copy: PublicCopy, status: InvoiceEntry["status"]): string {
  return {
    paid: copy.billingInvoicesStatusPaidLabel,
    refunded: copy.billingInvoicesStatusRefundedLabel,
    partially_refunded: copy.billingInvoicesStatusPartiallyRefundedLabel,
    failed: copy.billingInvoicesStatusFailedLabel,
    pending: copy.billingInvoicesStatusPendingLabel,
    cancelled: copy.billingInvoicesStatusCancelledLabel,
  }[status];
}

function statusVariant(status: InvoiceEntry["status"]): "secondary" | "destructive" | "outline" {
  if (status === "failed" || status === "refunded") return "destructive";
  if (status === "partially_refunded" || status === "pending" || status === "cancelled") return "outline";
  return "secondary";
}

function formatAmount(totalCents: number, currency: string, localization: PublicLocalization): string {
  return formatCurrency(totalCents, { ...localization, currency });
}

function useInvoicesQuery() {
  return useInfiniteQuery<
    InvoicesPageData,
    Error,
    InfiniteData<InvoicesPageData, string | undefined>,
    typeof billingInvoicesQueryKey,
    string | undefined
  >(
    {
      queryKey: billingInvoicesQueryKey,
      initialPageParam: undefined,
      queryFn: ({ pageParam, signal }) =>
        createWorkspaceAccountClient().billing.invoices(
          pageParam === undefined
            ? { limit: defaultHistoryPageSize }
            : { limit: defaultHistoryPageSize, before: pageParam },
          { signal },
        ),
      getNextPageParam: (lastPage) => lastPage.next,
    },
    workspaceClient.queryClient,
  );
}

function InvoicesTableHeader({ copy }: { copy: PublicCopy }) {
  return (
    <TableHeader>
      <TableRow>
        <TableHead scope="col">{copy.billingInvoicesDateColumn}</TableHead>
        <TableHead scope="col">{copy.billingInvoicesItemColumn}</TableHead>
        <TableHead scope="col">{copy.billingInvoicesAmountColumn}</TableHead>
        <TableHead scope="col">{copy.billingInvoicesStatusColumn}</TableHead>
        <TableHead scope="col">{copy.billingInvoicesDownloadColumn}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function InvoiceRow({ entry, copy, localization }: CopyLoc & { entry: InvoiceEntry }) {
  const date = formatDateTime(entry.date, localization);
  const item = itemLabel(copy, entry.item, localization);
  const amount = formatAmount(entry.totalCents, entry.currency, localization);
  return (
    <TableRow>
      <TableCell className="whitespace-nowrap">{date}</TableCell>
      <TableCell>{item}</TableCell>
      <TableCell className="tabular-nums">{amount}</TableCell>
      <TableCell>
        <Badge variant={statusVariant(entry.status)}>{statusLabel(copy, entry.status)}</Badge>
      </TableCell>
      <TableCell>
        {entry.canDownloadInvoice ? (
          <a
            aria-label={formatCopy(copy.billingInvoicesDownloadAriaLabel, { item, date })}
            className={cn(buttonVariants({ size: "sm", variant: "outline" }))}
            download={`invoice-${entry.id}.pdf`}
            href={invoicePdfHref(entry.id)}
          >
            {copy.billingInvoicesDownloadLabel}
          </a>
        ) : (
          <span className="text-sm text-muted-foreground">{copy.billingInvoicesNoDownloadLabel}</span>
        )}
      </TableCell>
    </TableRow>
  );
}

type InvoicesTableProps = CopyLoc & {
  headingId: string;
  entries: InvoiceEntry[];
  isFetchNextPageError: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onLoadMore: () => void;
};

function InvoicesTableContent(props: InvoicesTableProps) {
  const { copy, localization, entries } = props;
  return (
    <div className="mt-3">
      <Table aria-labelledby={props.headingId}>
        <InvoicesTableHeader copy={copy} />
        <TableBody>
          {entries.map((entry) => (
            <InvoiceRow copy={copy} entry={entry} key={entry.id} localization={localization} />
          ))}
        </TableBody>
      </Table>
      {props.isFetchNextPageError && (
        <Alert className="mt-4" title={copy.billingInvoicesLoadMoreErrorMessage} variant="destructive" />
      )}
      {props.hasNextPage && (
        <div className="mt-4 flex justify-end">
          <Button
            disabled={props.isFetchingNextPage}
            focusableWhenDisabled
            onClick={props.onLoadMore}
            size="sm"
            type="button"
            variant="outline"
          >
            {props.isFetchingNextPage ? copy.billingInvoicesLoadingMoreLabel : copy.billingInvoicesLoadMoreLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

function InvoicesBody({ copy, localization }: CopyLoc) {
  const headingId = useId();
  const invoices = useInvoicesQuery();
  if (invoices.isPending) return <Spinner />;
  if (invoices.data === undefined) {
    return (
      <AccountErrorAlert
        copy={copy}
        error={invoices.error}
        fallbackMessage={copy.billingInvoicesLoadErrorMessage}
        onRetry={() => void invoices.refetch()}
        signInHref={BILLING_SIGN_IN_PATH}
      />
    );
  }
  const entries: InvoiceEntry[] = invoices.data.pages.flatMap((page: InvoicesPageData) => page.entries);
  return (
    <section aria-labelledby={headingId}>
      <h2 className="text-xl font-semibold text-foreground" id={headingId}>
        {copy.billingInvoicesTableHeading}
      </h2>
      {entries.length === 0 ? (
        <output className="mt-3 block text-sm">{copy.billingInvoicesEmptyMessage}</output>
      ) : (
        <InvoicesTableContent
          copy={copy}
          entries={entries}
          hasNextPage={invoices.hasNextPage}
          headingId={headingId}
          isFetchingNextPage={invoices.isFetchingNextPage}
          isFetchNextPageError={invoices.isFetchNextPageError}
          localization={localization}
          onLoadMore={() => void invoices.fetchNextPage()}
        />
      )}
    </section>
  );
}

export function BillingInvoicesPage() {
  const {
    content: { copy },
    screen,
  } = useRuntimeShell();
  return (
    <WorkspaceScreen {...screen} heading={copy.billingInvoicesHeading} wide>
      <p>{copy.billingInvoicesIntro}</p>
      <p className="mt-2 text-sm">
        <a
          className="rounded-sm font-medium text-link hover:text-link-hover hover:underline"
          href={APP_ROUTES.billing}
        >
          {copy.billingInvoicesBackLabel}
        </a>
      </p>
      <div className="mt-6">
        <InvoicesBody copy={copy} localization={screen.localization} />
      </div>
    </WorkspaceScreen>
  );
}
