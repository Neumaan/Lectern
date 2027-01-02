import { marketingSettingsFor } from "@acme/config";
import { useState } from "react";
import type { ConfigHistory, ConfigReviewResponse } from "./staff-console-client.ts";
import { defaultRollbackTarget, initialSettingsFrom } from "./staff-console-runner.ts";

function useRollbackDraft(history: ConfigHistory | undefined, createIdempotencyKey: () => string) {
  const [rollbackVersion, setRollbackVersion] = useState(() =>
    history === undefined ? "" : defaultRollbackTarget(history),
  );
  const [rollbackReason, setRollbackReason] = useState("");
  const [rollbackKey, setRollbackKey] = useState(() => createIdempotencyKey());
  return { rollbackVersion, setRollbackVersion, rollbackReason, setRollbackReason, rollbackKey, setRollbackKey };
}

/** The review a draft last had, and the version it was compared with. Publishing over any other undoes it unseen. */
function useDraftReview(history: ConfigHistory | undefined) {
  const [review, setReview] = useState<ConfigReviewResponse | undefined>(undefined);
  const [comparedVersion, setComparedVersion] = useState(history?.activeVersion);
  const [reviewAgain, setReviewAgain] = useState(false);
  const compareWith = (reviewed: ConfigReviewResponse) => {
    setReview(reviewed);
    setComparedVersion(reviewed.activeVersion);
    setReviewAgain(false);
  };
  const activeVersionChanged = () => {
    setReview(undefined);
    setComparedVersion(undefined);
    setReviewAgain(true);
  };
  return {
    review,
    setReview,
    comparedVersion,
    setComparedVersion,
    reviewAgain,
    compareWith,
    activeVersionChanged,
  };
}

function initialDraftJson(history: ConfigHistory | undefined): string {
  if (history === undefined) return "";
  const settings = initialSettingsFrom(history);
  return JSON.stringify(
    {
      ...settings,
      billing: settings.billing ?? history.billingDefaults,
      marketing: { ...marketingSettingsFor(settings), ...settings.marketing },
    },
    null,
    2,
  );
}

/** Everything the publish and rollback forms hold, with a new idempotency key for each changed command. */
export function useActionDrafts(history: ConfigHistory | undefined, createIdempotencyKey: () => string) {
  const [draft, setDraft] = useState(() => initialDraftJson(history));
  const [publishReason, setPublishReason] = useState("");
  const [publishKey, setPublishKey] = useState(() => createIdempotencyKey());
  const { setReview, setComparedVersion, ...reviewed } = useDraftReview(history);
  const rollback = useRollbackDraft(history, createIdempotencyKey);
  const changeDraft = (value: string) => {
    setDraft(value);
    setPublishKey(createIdempotencyKey());
    if (reviewed.review !== undefined && value !== draft) {
      setComparedVersion(undefined);
    }
    setReview(undefined);
  };
  const published = (version: number) => {
    setPublishKey(createIdempotencyKey());
    setReview(undefined);
    setComparedVersion(version);
  };
  const changePublishReason = (value: string) => {
    setPublishReason(value);
    setPublishKey(createIdempotencyKey());
  };
  return {
    draft,
    changeDraft,
    publishReason,
    changePublishReason,
    publishKey,
    setPublishKey,
    published,
    ...reviewed,
    ...rollback,
  };
}
