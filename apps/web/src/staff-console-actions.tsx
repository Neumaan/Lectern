import type { PublicContent, PublicCopy, UiLabels } from "@acme/config";
import { Button } from "@acme/ui";
import { useState, type SubmitEvent } from "react";
import { PublishCard, RollbackCard } from "./staff-console-cards.tsx";
import type { ConfigHistory, ConfigReviewResponse } from "./staff-console-client.ts";
import { useActionDrafts } from "./staff-console-drafts.ts";
import {
  ActionFeedbackAlert,
  ReverificationPrompt,
  type ReverifySecondFactor,
} from "./staff-console-feedback.tsx";
import {
  defaultRollbackTarget,
  executePublish,
  executeReadiness,
  executeRepair,
  executeReview,
  executeRollback,
  parseDraftSettings,
  useStaffActionRunner,
  type BusyAction,
} from "./staff-console-runner.ts";

export type { ReverifySecondFactor };

const defaultIdempotencyKey = () => crypto.randomUUID();

function QuickOpsHeader({
  copy,
  busy,
  onRepair,
  onReadiness,
}: {
  copy: PublicCopy;
  busy: BusyAction;
  onRepair: () => void;
  onReadiness: () => void;
}) {
  const isBusy = busy !== undefined;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold text-foreground" id="staff-actions-heading">
        {copy.staffConsoleActionsHeading}
      </h2>
      <div className="flex flex-wrap gap-2">
        <Button disabled={isBusy} onClick={onRepair} type="button" variant="outline">
          {busy === "repair" ? copy.staffConsoleRepairingLabel : copy.staffConsoleRepairDeliveryAction}
        </Button>
        <Button disabled={isBusy} onClick={onReadiness} type="button" variant="outline">
          {busy === "readiness" ? copy.staffConsoleCheckingReadinessLabel : copy.staffConsoleCheckReadinessAction}
        </Button>
      </div>
    </div>
  );
}

function runReviewDraft(
  runner: ReturnType<typeof useStaffActionRunner>,
  copy: PublicCopy,
  { draft, history }: { draft: string; history: ConfigHistory | undefined },
  onReviewed: (review: ConfigReviewResponse) => void,
) {
  const settings = parseDraftSettings(draft, history);
  if (settings === undefined) {
    return runner.setFeedback({ variant: "destructive", title: copy.staffConsoleInvalidDraftMessage });
  }
  void executeReview(runner, settings, onReviewed);
}

function runPublishDraft(
  runner: ReturnType<typeof useStaffActionRunner>,
  copy: PublicCopy,
  params: {
    draft: string;
    history: ConfigHistory | undefined;
    expectedVersion: number;
    idempotencyKey: string;
    reason: string;
  },
  onSuccess: (version: number) => void,
) {
  const settings = parseDraftSettings(params.draft, params.history);
  if (settings === undefined) {
    return runner.setFeedback({ variant: "destructive", title: copy.staffConsoleInvalidDraftMessage });
  }
  const reason = params.reason.trim();
  void executePublish(
    runner,
    copy,
    {
      expectedVersion: params.expectedVersion,
      idempotencyKey: params.idempotencyKey,
      settings,
      ...(reason.length === 0 ? {} : { reason }),
    },
    onSuccess,
  );
}

type ActionCardsProps = {
  copy: PublicCopy;
  uiLabels: UiLabels;
  history: ConfigHistory | undefined;
  drafts: ReturnType<typeof useActionDrafts>;
  runner: ReturnType<typeof useStaffActionRunner>;
  createKey: () => string;
  onHistoryInvalidated: () => void;
};

function PublishActionCard({ copy, uiLabels, history, drafts, runner, onHistoryInvalidated }: ActionCardsProps) {
  const expectedVersion = drafts.comparedVersion;
  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (expectedVersion === undefined) return;
    const params = {
      draft: drafts.draft,
      history,
      expectedVersion,
      idempotencyKey: drafts.publishKey,
      reason: drafts.publishReason,
    };
    runPublishDraft(runner, copy, params, (version) => {
      drafts.published(version);
      onHistoryInvalidated();
    });
  };
  return (
    <PublishCard
      busy={runner.busy}
      copy={copy}
      uiLabels={uiLabels}
      draft={drafts.draft}
      onDraftChange={drafts.changeDraft}
      onReasonChange={drafts.changePublishReason}
      onReview={() => runReviewDraft(runner, copy, { draft: drafts.draft, history }, drafts.compareWith)}
      onSubmit={onSubmit}
      publishKey={drafts.publishKey}
      publishEnabled={expectedVersion !== undefined}
      publishReason={drafts.publishReason}
      reviewAgain={drafts.reviewAgain}
      review={drafts.review}
    />
  );
}

function currentRollbackTarget(history: ConfigHistory, version: string) {
  return history.versions.some((entry) => String(entry.version) === version)
    ? version
    : defaultRollbackTarget(history);
}

function useRollbackVersions({ history, drafts, createKey }: ActionCardsProps) {
  const [enteredActiveVersion, setEnteredActiveVersion] = useState("");
  const selectedVersion =
    history === undefined ? drafts.rollbackVersion : currentRollbackTarget(history, drafts.rollbackVersion);
  const expectedVersion = history?.activeVersion ?? Number(enteredActiveVersion);
  const sourceVersion = Number(selectedVersion);
  const changeVersion = (setVersion: (version: string) => void) => (version: string) => {
    setVersion(version);
    drafts.setRollbackKey(createKey());
  };
  return {
    expectedVersion,
    sourceVersion,
    fields: {
      enteredActiveVersion,
      selectedVersion,
      onActiveVersionChange: changeVersion(setEnteredActiveVersion),
      onVersionChange: changeVersion(drafts.setRollbackVersion),
      validVersions: [expectedVersion, sourceVersion].every(
        (version) => Number.isSafeInteger(version) && version > 0,
      ),
    },
  };
}

function RollbackActionCard(props: ActionCardsProps) {
  const { copy, history, drafts, runner, createKey, onHistoryInvalidated } = props;
  const { expectedVersion, sourceVersion, fields } = useRollbackVersions(props);
  if (history?.versions.length === 0) return null;
  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!fields.validVersions) return;
    const payload = {
      expectedVersion,
      sourceVersion,
      idempotencyKey: drafts.rollbackKey,
      reason: drafts.rollbackReason,
    };
    void executeRollback(runner, copy, payload, () => {
      drafts.setRollbackKey(createKey());
      drafts.activeVersionChanged();
      onHistoryInvalidated();
    });
  };
  const onReasonChange = (v: string) => {
    drafts.setRollbackReason(v);
    drafts.setRollbackKey(createKey());
  };
  return (
    <RollbackCard
      {...fields}
      busy={runner.busy}
      copy={copy}
      history={history}
      onReasonChange={onReasonChange}
      onSubmit={onSubmit}
      rollbackKey={drafts.rollbackKey}
      rollbackReason={drafts.rollbackReason}
    />
  );
}

type StaffConsoleActionsProps = {
  history: ConfigHistory | undefined;
  content: PublicContent;
  onHistoryInvalidated: () => void;
  onReverify?: ReverifySecondFactor | undefined;
  createIdempotencyKey?: (() => string) | undefined;
};

/**
 * Staff console actions for reviewing, publishing, rolling back settings,
 * repairing public delivery, and checking database readiness.
 */
export function StaffConsoleActions(props: StaffConsoleActionsProps) {
  const { content, history, onHistoryInvalidated, onReverify } = props;
  const createKey = props.createIdempotencyKey ?? defaultIdempotencyKey;
  const { copy, uiLabels } = content;
  const drafts = useActionDrafts(history, createKey);
  const runner = useStaffActionRunner(copy);
  const reload = () => {
    runner.setFeedback(undefined);
    runner.setReverification(undefined);
    drafts.setPublishKey(createKey());
    drafts.setRollbackKey(createKey());
    drafts.activeVersionChanged();
    onHistoryInvalidated();
  };
  const card = { copy, uiLabels, createKey, drafts, history, onHistoryInvalidated, runner };
  return (
    <section aria-labelledby="staff-actions-heading" className="space-y-4">
      <QuickOpsHeader
        busy={runner.busy}
        copy={copy}
        onReadiness={() => void executeReadiness(runner, copy)}
        onRepair={() => void executeRepair(runner, copy)}
      />
      {runner.reverification !== undefined && (
        <ReverificationPrompt
          body={copy.staffConsoleReverificationActionBody}
          busy={runner.busy !== undefined}
          content={content}
          onCancel={() => runner.setReverification(undefined)}
          onReverify={onReverify}
          onRetry={() => void runner.reverification?.retry()}
          requestId={runner.reverification.requestId}
        />
      )}
      <ActionFeedbackAlert copy={copy} feedback={runner.feedback} onReloadAfterConflict={reload} />
      <PublishActionCard {...card} />
      <RollbackActionCard {...card} />
    </section>
  );
}
