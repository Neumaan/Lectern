import { authenticatorCodeLength } from "@acme/auth-browser";
import {
  APP_ROUTES,
  defaultProductSettings,
  formatCopy,
  productSettingsSchema,
  type ProductSettings,
  type PublicContent,
  type PublicCopy,
} from "@acme/config";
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
import { useState, type SubmitEvent } from "react";
import {
  checkReadiness,
  publishConfig,
  repairConfigDelivery,
  reviewConfig,
  rollbackConfig,
  type ConfigHistory,
  type ConfigReviewResponse,
} from "./staff-console-client.ts";

export type ReverificationOutcome =
  | { readonly kind: "verified" }
  | { readonly kind: "incorrect" }
  | { readonly kind: "unavailable" };

export type ReverifySecondFactor = (code: string) => Promise<ReverificationOutcome>;

type Feedback =
  | {
      readonly variant: "success" | "warning" | "destructive";
      readonly title: string;
      readonly body?: string;
      readonly requestId?: string;
    }
  | { readonly variant: "conflict"; readonly requestId?: string }
  | { readonly variant: "signed-out" };

type PendingReverification = {
  readonly requestId?: string;
  readonly retry: () => Promise<void>;
};

type BusyAction = "review" | "publish" | "rollback" | "repair" | "readiness" | undefined;

const defaultIdempotencyKey = () => crypto.randomUUID();
const totpPattern = `[0-9]{${authenticatorCodeLength}}`;

function parseDraftSettings(raw: string): ProductSettings | undefined {
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const parsed = productSettingsSchema.safeParse(decoded, { jitless: true });
  return parsed.success ? parsed.data : undefined;
}

function initialSettingsFrom(history: ConfigHistory): ProductSettings {
  const active = history.versions.find((entry) => entry.version === history.activeVersion);
  return active?.settings ?? history.versions[0]?.settings ?? defaultProductSettings;
}

function defaultRollbackTarget(history: ConfigHistory): string {
  const previous = history.versions.find((entry) => entry.version !== history.activeVersion);
  const fallback = previous ?? history.versions[0];
  return fallback === undefined ? "" : String(fallback.version);
}

function ReferenceLine({ copy, requestId }: { copy: PublicCopy; requestId: string | undefined }) {
  if (requestId === undefined) return null;
  return (
    <p className="mt-1 font-mono text-xs">
      {copy.referenceLabel}: {requestId}
    </p>
  );
}

function ReviewSummary({ copy, review }: { copy: PublicCopy; review: ConfigReviewResponse }) {
  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle>{copy.staffConsoleReviewHeading}</CardTitle>
        <CardDescription>
          {copy.staffConsoleActiveVersionLabel}: v{review.activeVersion}
        </CardDescription>
      </CardHeader>
      <CardContent>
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

function ReverificationPrompt({
  content,
  busy,
  requestId,
  onReverify,
  onRetry,
  onCancel,
}: {
  content: PublicContent;
  busy: boolean;
  requestId: string | undefined;
  onReverify: ReverifySecondFactor | undefined;
  onRetry: () => void;
  onCancel: () => void;
}) {
  const { copy, signIn } = content;
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localProblem, setLocalProblem] = useState<"incorrect" | "unavailable" | undefined>(undefined);

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (onReverify === undefined) return;
    setSubmitting(true);
    setLocalProblem(undefined);
    const outcome = await onReverify(code.trim());
    setSubmitting(false);
    if (outcome.kind === "verified") {
      setCode("");
      onRetry();
      return;
    }
    setLocalProblem(outcome.kind);
  };

  return (
    <Alert className="mt-4" title={copy.staffConsoleReverificationHeading} variant="warning">
      <p>{copy.staffConsoleReverificationActionBody}</p>
      <ReferenceLine copy={copy} requestId={requestId} />
      {onReverify === undefined ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button disabled={busy} onClick={onRetry} type="button">
            {copy.retryLabel}
          </Button>
          <Button disabled={busy} onClick={onCancel} type="button" variant="outline">
            {copy.staffConsoleCancelAction}
          </Button>
        </div>
      ) : (
        <form aria-busy={busy || submitting} className="mt-4 grid max-w-sm gap-3" onSubmit={(e) => void submit(e)}>
          {localProblem !== undefined && (
            <p className="text-sm font-medium text-destructive">
              {localProblem === "incorrect" ? signIn.authenticatorIncorrectBody : signIn.unavailableBody}
            </p>
          )}
          <p className="text-sm">
            {formatCopy(signIn.authenticatorPrompt, { codeLength: authenticatorCodeLength })}
          </p>
          <Label htmlFor="staff-reverify-code">{signIn.authenticatorCodeLabel}</Label>
          <Input
            autoComplete="one-time-code"
            disabled={busy || submitting}
            id="staff-reverify-code"
            inputMode="numeric"
            maxLength={authenticatorCodeLength}
            name="code"
            onChange={(event) => setCode(event.target.value)}
            pattern={totpPattern}
            required
            value={code}
          />
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || submitting} type="submit">
              {submitting ? signIn.verifyingLabel : signIn.verifyLabel}
            </Button>
            <Button disabled={busy || submitting} onClick={onCancel} type="button" variant="outline">
              {copy.staffConsoleCancelAction}
            </Button>
          </div>
        </form>
      )}
    </Alert>
  );
}

/**
 * Staff console actions for reviewing, publishing, rolling back settings,
 * repairing public delivery, and checking database readiness.
 */
export function StaffConsoleActions({
  history,
  content,
  onHistoryInvalidated,
  onReverify,
  createIdempotencyKey = defaultIdempotencyKey,
}: {
  history: ConfigHistory;
  content: PublicContent;
  onHistoryInvalidated: () => void;
  onReverify?: ReverifySecondFactor | undefined;
  createIdempotencyKey?: (() => string) | undefined;
}) {
  const { copy, signIn } = content;
  const [draft, setDraft] = useState(() => JSON.stringify(initialSettingsFrom(history), null, 2));
  const [publishReason, setPublishReason] = useState("");
  const [publishKey, setPublishKey] = useState(() => createIdempotencyKey());
  const [review, setReview] = useState<ConfigReviewResponse | undefined>(undefined);
  const [rollbackVersion, setRollbackVersion] = useState(() => defaultRollbackTarget(history));
  const [rollbackReason, setRollbackReason] = useState("");
  const [rollbackKey, setRollbackKey] = useState(() => createIdempotencyKey());
  const [busy, setBusy] = useState<BusyAction>(undefined);
  const [feedback, setFeedback] = useState<Feedback | undefined>(undefined);
  const [reverification, setReverification] = useState<PendingReverification | undefined>(undefined);

  const isBusy = busy !== undefined;
  const effectiveRollbackVersion =
    rollbackVersion.length > 0 && history.versions.some((entry) => String(entry.version) === rollbackVersion)
      ? rollbackVersion
      : defaultRollbackTarget(history);

  const rotateKeys = () => {
    setPublishKey(createIdempotencyKey());
    setRollbackKey(createIdempotencyKey());
  };

  const handleCommonError = (
    result:
      | { readonly kind: "not-found" }
      | { readonly kind: "signed-out" }
      | { readonly kind: "reverification-required"; readonly requestId?: string }
      | { readonly kind: "conflict"; readonly requestId?: string }
      | { readonly kind: "error"; readonly requestId?: string },
    retry: () => Promise<void>,
  ) => {
    if (result.kind === "signed-out") {
      setFeedback({ variant: "signed-out" });
      return;
    }
    if (result.kind === "not-found") {
      setFeedback({ variant: "destructive", title: copy.staffConsoleActionNotFoundMessage });
      return;
    }
    if (result.kind === "conflict") {
      setFeedback({
        variant: "conflict",
        ...(result.requestId === undefined ? {} : { requestId: result.requestId }),
      });
      return;
    }
    if (result.kind === "reverification-required") {
      setReverification({
        ...(result.requestId === undefined ? {} : { requestId: result.requestId }),
        retry,
      });
      return;
    }
    setFeedback({
      variant: "destructive",
      title: copy.staffConsoleActionErrorMessage,
      ...(result.requestId === undefined ? {} : { requestId: result.requestId }),
    });
  };

  const runReview = async (settings: ProductSettings) => {
    setBusy("review");
    setFeedback(undefined);
    setReverification(undefined);
    const result = await reviewConfig({ settings });
    setBusy(undefined);
    if (result.kind === "ok") {
      setReview(result.data);
      return;
    }
    handleCommonError(result, () => runReview(settings));
  };

  const runPublish = async (payload: {
    expectedVersion: number;
    idempotencyKey: string;
    settings: ProductSettings;
    reason?: string;
  }) => {
    setBusy("publish");
    setFeedback(undefined);
    setReverification(undefined);
    const result = await publishConfig(payload);
    setBusy(undefined);
    if (result.kind === "ok") {
      const { status, resultingVersion, replayed } = result.data;
      setFeedback({
        variant: status === "delivered" ? "success" : "warning",
        title: formatCopy(
          status === "delivered" ? copy.staffConsolePublishedMessage : copy.staffConsolePendingDeliveryMessage,
          { version: resultingVersion },
        ),
        ...(replayed ? { body: copy.staffConsoleReplayedMessage } : {}),
      });
      setPublishKey(createIdempotencyKey());
      setReview(undefined);
      onHistoryInvalidated();
      return;
    }
    handleCommonError(result, () => runPublish(payload));
  };

  const runRollback = async (payload: {
    expectedVersion: number;
    sourceVersion: number;
    idempotencyKey: string;
    reason: string;
  }) => {
    setBusy("rollback");
    setFeedback(undefined);
    setReverification(undefined);
    const result = await rollbackConfig(payload);
    setBusy(undefined);
    if (result.kind === "ok") {
      const { status, resultingVersion, sourceVersion, replayed } = result.data;
      setFeedback({
        variant: status === "delivered" ? "success" : "warning",
        title:
          status === "delivered"
            ? formatCopy(copy.staffConsoleRolledBackMessage, {
                sourceVersion: sourceVersion ?? payload.sourceVersion,
                version: resultingVersion,
              })
            : formatCopy(copy.staffConsolePendingDeliveryMessage, { version: resultingVersion }),
        ...(replayed ? { body: copy.staffConsoleReplayedMessage } : {}),
      });
      setRollbackKey(createIdempotencyKey());
      onHistoryInvalidated();
      return;
    }
    handleCommonError(result, () => runRollback(payload));
  };

  const runRepair = async () => {
    setBusy("repair");
    setFeedback(undefined);
    setReverification(undefined);
    const result = await repairConfigDelivery();
    setBusy(undefined);
    if (result.kind === "ok") {
      const { status, targetVersion } = result.data;
      setFeedback({
        variant: status === "delivered" ? "success" : "warning",
        title: formatCopy(
          status === "delivered" ? copy.staffConsoleRepairedMessage : copy.staffConsoleRepairPendingMessage,
          { version: targetVersion },
        ),
      });
      return;
    }
    handleCommonError(result, () => runRepair());
  };

  const runReadiness = async () => {
    setBusy("readiness");
    setFeedback(undefined);
    setReverification(undefined);
    const result = await checkReadiness();
    setBusy(undefined);
    if (result.kind === "ready") {
      setFeedback({ variant: "success", title: copy.staffConsoleReadinessReadyMessage });
      return;
    }
    if (result.kind === "unavailable") {
      setFeedback({ variant: "destructive", title: copy.staffConsoleReadinessUnavailableMessage });
      return;
    }
    handleCommonError(result, () => runReadiness());
  };

  const handleReviewClick = () => {
    const parsed = parseDraftSettings(draft);
    if (parsed === undefined) {
      setFeedback({ variant: "destructive", title: copy.staffConsoleInvalidDraftMessage });
      return;
    }
    void runReview(parsed);
  };

  const handlePublishSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parseDraftSettings(draft);
    if (parsed === undefined) {
      setFeedback({ variant: "destructive", title: copy.staffConsoleInvalidDraftMessage });
      return;
    }
    const reason = publishReason.trim();
    void runPublish({
      expectedVersion: history.activeVersion,
      idempotencyKey: publishKey,
      settings: parsed,
      ...(reason.length === 0 ? {} : { reason }),
    });
  };

  const handleRollbackSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const reason = rollbackReason.trim();
    if (reason.length === 0) {
      setFeedback({ variant: "destructive", title: copy.staffConsoleRollbackReasonRequired });
      return;
    }
    const sourceVersion = Number(effectiveRollbackVersion);
    if (!Number.isInteger(sourceVersion) || sourceVersion < 1) {
      setFeedback({ variant: "destructive", title: copy.staffConsoleActionErrorMessage });
      return;
    }
    void runRollback({
      expectedVersion: history.activeVersion,
      sourceVersion,
      idempotencyKey: rollbackKey,
      reason,
    });
  };

  const handleReloadAfterConflict = () => {
    setFeedback(undefined);
    setReverification(undefined);
    rotateKeys();
    onHistoryInvalidated();
  };

  return (
    <section aria-labelledby="staff-actions-heading" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-foreground" id="staff-actions-heading">
          {copy.staffConsoleActionsHeading}
        </h2>
        <div className="flex flex-wrap gap-2">
          <Button disabled={isBusy} onClick={() => void runRepair()} type="button" variant="outline">
            {busy === "repair" ? copy.staffConsoleRepairingLabel : copy.staffConsoleRepairDeliveryAction}
          </Button>
          <Button disabled={isBusy} onClick={() => void runReadiness()} type="button" variant="outline">
            {busy === "readiness"
              ? copy.staffConsoleCheckingReadinessLabel
              : copy.staffConsoleCheckReadinessAction}
          </Button>
        </div>
      </div>

      {reverification !== undefined && (
        <ReverificationPrompt
          busy={isBusy}
          content={content}
          onCancel={() => setReverification(undefined)}
          onReverify={onReverify}
          onRetry={() => void reverification.retry()}
          requestId={reverification.requestId}
        />
      )}

      {feedback?.variant === "signed-out" && (
        <Alert title={copy.settingsFallbackMessage} variant="destructive">
          <Button
            className="mt-3"
            onClick={() => {
              window.location.assign(APP_ROUTES.signIn);
            }}
            type="button"
          >
            {signIn.heading}
          </Button>
        </Alert>
      )}

      {feedback?.variant === "conflict" && (
        <Alert title={copy.staffConsoleConflictHeading} variant="warning">
          <p>{copy.staffConsoleConflictBody}</p>
          <ReferenceLine copy={copy} requestId={feedback.requestId} />
          <Button className="mt-3" onClick={handleReloadAfterConflict} type="button">
            {copy.staffConsoleReloadHistoryAction}
          </Button>
        </Alert>
      )}

      {feedback !== undefined && feedback.variant !== "signed-out" && feedback.variant !== "conflict" && (
        <Alert title={feedback.title} variant={feedback.variant}>
          {feedback.body !== undefined && <p>{feedback.body}</p>}
          <ReferenceLine copy={copy} requestId={feedback.requestId} />
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{copy.staffConsolePublishHeading}</CardTitle>
          <CardDescription>{copy.staffConsoleDraftHint}</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-3" onSubmit={handlePublishSubmit}>
            <div className="grid gap-1.5">
              <Label htmlFor="staff-settings-draft">{copy.staffConsoleDraftLabel}</Label>
              <Textarea
                className="min-h-40 font-mono text-xs"
                disabled={isBusy}
                id="staff-settings-draft"
                onChange={(event) => {
                  setDraft(event.target.value);
                  setPublishKey(createIdempotencyKey());
                  setReview(undefined);
                }}
                value={draft}
              />
            </div>
            <div className="grid max-w-md gap-1.5">
              <Label htmlFor="staff-publish-reason">{copy.staffConsoleReasonLabel}</Label>
              <Input
                disabled={isBusy}
                id="staff-publish-reason"
                maxLength={500}
                onChange={(event) => {
                  setPublishReason(event.target.value);
                  setPublishKey(createIdempotencyKey());
                }}
                value={publishReason}
              />
            </div>
            <p className="font-mono text-xs text-muted-foreground">
              {copy.staffConsoleIdempotencyKeyLabel}: {publishKey}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={isBusy} onClick={handleReviewClick} type="button" variant="outline">
                {busy === "review" ? copy.staffConsoleReviewingLabel : copy.staffConsoleReviewAction}
              </Button>
              <Button disabled={isBusy} type="submit">
                {busy === "publish" ? copy.staffConsolePublishingLabel : copy.staffConsolePublishSubmitAction}
              </Button>
            </div>
          </form>
          {review !== undefined && <ReviewSummary copy={copy} review={review} />}
        </CardContent>
      </Card>

      {history.versions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{copy.staffConsoleRollbackHeading}</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="grid max-w-md gap-3" onSubmit={handleRollbackSubmit}>
              <div className="grid gap-1.5">
                <Label htmlFor="staff-rollback-version">{copy.staffConsoleRollbackVersionLabel}</Label>
                <NativeSelect
                  disabled={isBusy}
                  id="staff-rollback-version"
                  onChange={(event) => {
                    setRollbackVersion(event.target.value);
                    setRollbackKey(createIdempotencyKey());
                  }}
                  value={effectiveRollbackVersion}
                >
                  {history.versions.map((entry) => (
                    <option key={entry.version} value={String(entry.version)}>
                      v{entry.version}
                      {entry.version === history.activeVersion ? ` (${copy.staffConsoleActiveBadge})` : ""}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="staff-rollback-reason">{copy.staffConsoleReasonLabel}</Label>
                <Input
                  disabled={isBusy}
                  id="staff-rollback-reason"
                  maxLength={500}
                  onChange={(event) => {
                    setRollbackReason(event.target.value);
                    setRollbackKey(createIdempotencyKey());
                  }}
                  value={rollbackReason}
                />
              </div>
              <p className="font-mono text-xs text-muted-foreground">
                {copy.staffConsoleIdempotencyKeyLabel}: {rollbackKey}
              </p>
              <div>
                <Button disabled={isBusy} type="submit" variant="outline">
                  {busy === "rollback" ? copy.staffConsoleRollingBackLabel : copy.staffConsoleRollbackSubmitAction}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
