import type { PrivateAccountClient } from "@acme/api-contract";
import {
  formatCopy,
  formatDateTime,
  formatNumber,
  type PublicCopy,
  type PublicLocalization,
  type UiLabels,
} from "@acme/config";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@acme/ui";
import { useId } from "react";

export type CreditsData = Awaited<ReturnType<PrivateAccountClient["billing"]["credits"]>>;
type Batch = CreditsData["batches"][number];
type HistoryEntry = CreditsData["history"]["entries"][number];
type Subscription = NonNullable<CreditsData["subscription"]>;

type CopyLoc = { copy: PublicCopy; localization: PublicLocalization };

const sourceLabel = (copy: PublicCopy, source: Batch["source"]) =>
  ({
    plan: copy.billingCreditsSourcePlanLabel,
    upgrade: copy.billingCreditsSourceUpgradeLabel,
    pack: copy.billingCreditsSourcePackLabel,
    correction: copy.billingCreditsSourceCorrectionLabel,
  })[source];

const movementLabel = (copy: PublicCopy, kind: HistoryEntry["kind"]) =>
  ({
    grant: copy.billingCreditsKindGrantLabel,
    hold: copy.billingCreditsKindHoldLabel,
    release: copy.billingCreditsKindReleaseLabel,
    charge: copy.billingCreditsKindChargeLabel,
    expiry: copy.billingCreditsKindExpiryLabel,
    reversal: copy.billingCreditsKindReversalLabel,
    correction: copy.billingCreditsKindCorrectionLabel,
  })[kind];

function keptActionsText(copy: PublicCopy, actions: Subscription["keptActions"]) {
  if (actions.length === 0) return "";
  const labels = {
    view: copy.billingKeptActionViewLabel,
    delete: copy.billingKeptActionDeleteLabel,
    revoke: copy.billingKeptActionRevokeLabel,
  } as const;
  return formatCopy(copy.billingKeptActionsMessage, { actions: actions.map((a) => labels[a]).join(", ") });
}

function formatSignedCredits(amount: number, localization: PublicLocalization) {
  const formatted = formatNumber(Math.abs(amount), localization);
  if (amount > 0) return `+${formatted}`;
  if (amount < 0) return `-${formatted}`;
  return formatted;
}

function entryDetails(copy: PublicCopy, entry: HistoryEntry, localization: PublicLocalization) {
  if (entry.action === undefined) return entry.reason ?? "—";
  const estimate = formatNumber(entry.action.estimate, localization);
  if (entry.action.charge === undefined) {
    return formatCopy(copy.billingCreditsActionEstimatePending, { estimate });
  }
  const charge = formatNumber(entry.action.charge, localization);
  return formatCopy(copy.billingCreditsActionEstimateCharge, { estimate, charge });
}

function BalanceCard({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="mt-1 text-3xl font-semibold tabular-nums text-foreground">{value}</p>
      </CardContent>
    </Card>
  );
}

export function CreditsSummary({ data, copy, localization }: CopyLoc & { data: CreditsData }) {
  return (
    <>
      {data.subscription?.state === "ended" && (
        <Alert className="mt-6" title={copy.billingEndedHeading}>
          {`${copy.billingCreditsEndedNotice} ${keptActionsText(copy, data.subscription.keptActions)}`.trim()}
        </Alert>
      )}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <BalanceCard
          label={copy.billingCreditsAvailableLabel}
          value={formatNumber(data.available, localization)}
        />
        <BalanceCard label={copy.billingCreditsHeldLabel} value={formatNumber(data.held, localization)} />
      </div>
      {data.checking.map((item) => (
        <Alert
          className="mt-4"
          key={`${item.until}-${item.credits}`}
          title={formatCopy(copy.billingCreditsCheckingMessage, {
            credits: formatNumber(item.credits, localization),
            date: formatDateTime(item.until, localization),
          })}
        />
      ))}
    </>
  );
}

function BatchRows({ batches, copy, localization }: CopyLoc & { batches: Batch[] }) {
  return (
    <TableBody>
      {batches.map((batch) => (
        <TableRow key={`${batch.source}-${batch.startsAt}-${batch.expiresAt}-${batch.credits}`}>
          <TableCell>{sourceLabel(copy, batch.source)}</TableCell>
          <TableCell className="tabular-nums">
            {formatCopy(copy.billingCreditsRemainingOfTotal, {
              remaining: formatNumber(batch.remaining, localization),
              total: formatNumber(batch.credits, localization),
            })}
          </TableCell>
          <TableCell>{formatDateTime(batch.expiresAt, localization)}</TableCell>
          <TableCell>
            <Badge variant={batch.frozen ? "destructive" : "secondary"}>
              {batch.frozen ? copy.billingCreditsFrozenStatusLabel : copy.billingCreditsActiveStatusLabel}
            </Badge>
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  );
}

export function BatchesSection({ batches, copy, localization }: CopyLoc & { batches: Batch[] }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mt-8">
      <h2 className="text-xl font-semibold text-foreground" id={headingId}>
        {copy.billingCreditsBatchesHeading}
      </h2>
      {batches.length === 0 ? (
        <output className="mt-3 block text-sm">{copy.billingCreditsEmptyBatchesMessage}</output>
      ) : (
        <div className="mt-3">
          <Table aria-labelledby={headingId}>
            <TableHeader>
              <TableRow>
                <TableHead>{copy.billingCreditsSourceColumn}</TableHead>
                <TableHead>{copy.billingCreditsRemainingColumn}</TableHead>
                <TableHead>{copy.billingCreditsExpiryColumn}</TableHead>
                <TableHead>{copy.billingCreditsStatusColumn}</TableHead>
              </TableRow>
            </TableHeader>
            <BatchRows batches={batches} copy={copy} localization={localization} />
          </Table>
        </div>
      )}
    </section>
  );
}

function HistoryHeader({ copy }: { copy: PublicCopy }) {
  return (
    <TableHeader>
      <TableRow>
        <TableHead>{copy.billingCreditsDateColumn}</TableHead>
        <TableHead>{copy.billingCreditsMovementColumn}</TableHead>
        <TableHead>{copy.billingCreditsAmountColumn}</TableHead>
        <TableHead>{copy.billingCreditsBatchColumn}</TableHead>
        <TableHead>{copy.billingCreditsDetailsColumn}</TableHead>
      </TableRow>
    </TableHeader>
  );
}

function HistoryTable({
  entries,
  copy,
  localization,
  headingId,
}: CopyLoc & { entries: HistoryEntry[]; headingId: string }) {
  return (
    <Table aria-labelledby={headingId}>
      <HistoryHeader copy={copy} />
      <TableBody>
        {entries.map((entry) => (
          <TableRow key={entry.id}>
            <TableCell className="whitespace-nowrap">{formatDateTime(entry.at, localization)}</TableCell>
            <TableCell>{movementLabel(copy, entry.kind)}</TableCell>
            <TableCell className="tabular-nums">{formatSignedCredits(entry.amount, localization)}</TableCell>
            <TableCell>
              {formatCopy(copy.billingCreditsBatchSummary, {
                source: sourceLabel(copy, entry.batch.source),
                date: formatDateTime(entry.batch.expiresAt, localization),
              })}
            </TableCell>
            <TableCell>{entryDetails(copy, entry, localization)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

type PagerProps = {
  uiLabels: UiLabels;
  hasPrevious: boolean;
  nextCursor: string | undefined;
  isFetching: boolean;
  onPrevious: () => void;
  onNext: (cursor: string) => void;
};

function HistoryPager({ uiLabels, hasPrevious, nextCursor, isFetching, onPrevious, onNext }: PagerProps) {
  return (
    <nav aria-label={uiLabels.pagination} className="mt-4 flex items-center justify-end gap-2">
      <Button
        disabled={!hasPrevious || isFetching}
        focusableWhenDisabled
        onClick={onPrevious}
        size="sm"
        type="button"
        variant="outline"
      >
        {uiLabels.previousPage}
      </Button>
      <Button
        disabled={nextCursor === undefined || isFetching}
        focusableWhenDisabled
        onClick={() => {
          if (nextCursor !== undefined) onNext(nextCursor);
        }}
        size="sm"
        type="button"
        variant="outline"
      >
        {uiLabels.nextPage}
      </Button>
    </nav>
  );
}

export function HistorySection(
  props: CopyLoc & Omit<PagerProps, "nextCursor"> & { history: CreditsData["history"] },
) {
  const { history, copy, localization } = props;
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="mt-8">
      <h2 className="text-xl font-semibold text-foreground" id={headingId}>
        {copy.billingCreditsHistoryHeading}
      </h2>
      {history.entries.length === 0 ? (
        <output className="mt-3 block text-sm">{copy.billingCreditsEmptyHistoryMessage}</output>
      ) : (
        <div className="mt-3">
          <HistoryTable copy={copy} entries={history.entries} headingId={headingId} localization={localization} />
          <HistoryPager {...props} nextCursor={history.next} />
        </div>
      )}
    </section>
  );
}
