import { AUDIT_REASON_MAX_LENGTH, formatCopy, type PublicCopy } from "@acme/config";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  NativeSelect,
  Textarea,
} from "@acme/ui";
import type { ComponentProps, SubmitEvent } from "react";
import type { ConfigHistory, ConfigReviewResponse } from "./staff-console-client.ts";

type BusyAction = "review" | "publish" | "rollback" | "repair" | "readiness" | undefined;

function unavailablePrices(copy: PublicCopy, { candidate: { billing } }: ConfigReviewResponse) {
  if (!billing) return [];
  const plans = billing.plans.flatMap(({ label, prices }) =>
    prices
      .filter((p) => !p.dodoProductId)
      .map((p) => formatCopy(copy.staffConsolePlanInterval, { plan: label, months: p.intervalMonths })),
  );
  return [...plans, ...billing.packs.filter((p) => !p.dodoProductId).map((p) => p.label)];
}

function ReviewSummary({ copy, review }: { copy: PublicCopy; review: ConfigReviewResponse }) {
  const unavailable = unavailablePrices(copy, review);
  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle>{copy.staffConsoleReviewHeading}</CardTitle>
        <CardDescription>
          {copy.staffConsoleActiveVersionLabel}: v{review.activeVersion}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {unavailable.length > 0 && (
          <Alert variant="warning" title={copy.staffConsoleNotForSale}>
            {unavailable.join(", ")}
          </Alert>
        )}
        {review.changedFields.length === 0 ? (
          <p className="text-muted-foreground">{copy.staffConsoleNoChangesMessage}</p>
        ) : (
          <div>
            <p className="text-sm font-medium">{copy.staffConsoleChangedFieldsLabel}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {review.changedFields.map((field) => (
                <li key={field}>
                  <Badge variant="secondary">{field}</Badge>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function StaffInput({ id, label, ...props }: ComponentProps<typeof Input> & { id: string; label: string }) {
  return (
    <div className="grid max-w-md gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...props} />
    </div>
  );
}

function IdempotencyLine({ copy, value }: { copy: PublicCopy; value: string }) {
  return (
    <p className="font-mono text-xs text-muted-foreground">
      {copy.staffConsoleIdempotencyKeyLabel}: {value}
    </p>
  );
}

function PublishActions({
  copy,
  busy,
  onReview,
  publishEnabled,
}: {
  copy: PublicCopy;
  busy: BusyAction;
  onReview: () => void;
  publishEnabled: boolean;
}) {
  const isBusy = busy !== undefined;
  return (
    <div className="flex flex-wrap gap-2">
      <Button disabled={isBusy} onClick={onReview} type="button" variant="outline">
        {busy === "review" ? copy.staffConsoleReviewingLabel : copy.staffConsoleReviewAction}
      </Button>
      <Button disabled={isBusy || !publishEnabled} type="submit">
        {busy === "publish" ? copy.staffConsolePublishingLabel : copy.staffConsolePublishSubmitAction}
      </Button>
    </div>
  );
}

function DraftJsonField(props: {
  copy: PublicCopy;
  disabled: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor="staff-settings-draft">{props.copy.staffConsoleDraftLabel}</Label>
      <Textarea
        className="min-h-40 font-mono text-xs"
        disabled={props.disabled}
        id="staff-settings-draft"
        onChange={(event) => props.onChange(event.target.value)}
        value={props.value}
      />
    </div>
  );
}

type PublishCardProps = {
  copy: PublicCopy;
  draft: string;
  publishReason: string;
  publishKey: string;
  publishEnabled: boolean;
  /** The active version moved under this draft, so it has to be compared with it again. */
  reviewAgain: boolean;
  busy: BusyAction;
  review: ConfigReviewResponse | undefined;
  onDraftChange: (value: string) => void;
  onReasonChange: (value: string) => void;
  onReview: () => void;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
};

export function PublishCard(props: PublishCardProps) {
  const { copy, busy } = props;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.staffConsolePublishHeading}</CardTitle>
        <CardDescription>{copy.staffConsoleDraftHint}</CardDescription>
      </CardHeader>
      <CardContent>
        {props.reviewAgain && (
          <Alert className="mb-3" title={copy.staffConsoleReviewAgainMessage} variant="warning" />
        )}
        <form className="grid gap-3" onSubmit={props.onSubmit}>
          <DraftJsonField
            copy={copy}
            disabled={busy !== undefined}
            onChange={props.onDraftChange}
            value={props.draft}
          />
          <StaffInput
            disabled={busy !== undefined}
            id="staff-publish-reason"
            label={copy.staffConsoleReasonLabel}
            maxLength={AUDIT_REASON_MAX_LENGTH}
            onChange={(event) => props.onReasonChange(event.target.value)}
            value={props.publishReason}
          />
          <IdempotencyLine copy={copy} value={props.publishKey} />
          <PublishActions
            busy={busy}
            copy={copy}
            onReview={props.onReview}
            publishEnabled={props.publishEnabled}
          />
        </form>
        {props.review !== undefined && <ReviewSummary copy={copy} review={props.review} />}
      </CardContent>
    </Card>
  );
}

function RollbackVersionField(props: {
  copy: PublicCopy;
  history: ConfigHistory;
  disabled: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor="staff-rollback-version">{props.copy.staffConsoleRollbackVersionLabel}</Label>
      <NativeSelect
        disabled={props.disabled}
        id="staff-rollback-version"
        onChange={(event) => props.onChange(event.target.value)}
        value={props.value}
      >
        {props.history.versions.map((entry) => (
          <option key={entry.version} value={String(entry.version)}>
            v{entry.version}
            {entry.version === props.history.activeVersion ? ` (${props.copy.staffConsoleActiveBadge})` : ""}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

type RollbackCardProps = {
  copy: PublicCopy;
  history: ConfigHistory | undefined;
  selectedVersion: string;
  enteredActiveVersion: string;
  rollbackReason: string;
  rollbackKey: string;
  busy: BusyAction;
  validVersions: boolean;
  onVersionChange: (value: string) => void;
  onActiveVersionChange: (value: string) => void;
  onReasonChange: (value: string) => void;
  onSubmit: (event: SubmitEvent<HTMLFormElement>) => void;
};

function RollbackVersionFields({ props, disabled }: { props: RollbackCardProps; disabled: boolean }) {
  if (props.history !== undefined) {
    return (
      <RollbackVersionField
        copy={props.copy}
        disabled={disabled}
        history={props.history}
        onChange={props.onVersionChange}
        value={props.selectedVersion}
      />
    );
  }
  return (
    <>
      <StaffInput
        disabled={disabled}
        id="staff-rollback-active-version"
        label={props.copy.staffConsoleActiveVersionLabel}
        min={1}
        onChange={(event) => props.onActiveVersionChange(event.target.value)}
        type="number"
        value={props.enteredActiveVersion}
      />
      <StaffInput
        disabled={disabled}
        id="staff-rollback-version"
        label={props.copy.staffConsoleRollbackVersionLabel}
        min={1}
        onChange={(event) => props.onVersionChange(event.target.value)}
        type="number"
        value={props.selectedVersion}
      />
    </>
  );
}

export function RollbackCard(props: RollbackCardProps) {
  const { copy, busy } = props;
  const isBusy = busy !== undefined;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{copy.staffConsoleRollbackHeading}</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="grid max-w-md gap-3" onSubmit={props.onSubmit}>
          <RollbackVersionFields disabled={isBusy} props={props} />
          <StaffInput
            disabled={isBusy}
            id="staff-rollback-reason"
            label={copy.staffConsoleReasonLabel}
            maxLength={AUDIT_REASON_MAX_LENGTH}
            onChange={(event) => props.onReasonChange(event.target.value)}
            value={props.rollbackReason}
          />
          <IdempotencyLine copy={copy} value={props.rollbackKey} />
          <div>
            <Button disabled={isBusy || !props.validVersions} type="submit" variant="outline">
              {busy === "rollback" ? copy.staffConsoleRollingBackLabel : copy.staffConsoleRollbackSubmitAction}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
