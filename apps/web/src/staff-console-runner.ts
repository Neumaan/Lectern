import {
  defaultProductSettings,
  formatCopy,
  keepUnknownFields,
  productSettingsSchema,
  unknownFieldPaths,
  type ProductSettings,
  type PublicCopy,
} from "@acme/config";
import { useState } from "react";
import {
  checkReadiness,
  publishConfig,
  repairConfigDelivery,
  reviewConfig,
  rollbackConfig,
  type CatalogRefusal,
  type ConfigCommandOutcome,
  type ConfigHistory,
  type ConfigPublishRequest,
  type ConfigRollbackRequest,
  type StaffCommonError,
} from "./staff-console-client.ts";
import type { ConfigReviewResponse } from "./staff-console-client.ts";
import type { Feedback, PendingReverification } from "./staff-console-feedback.tsx";

export type BusyAction = "review" | "publish" | "rollback" | "repair" | "readiness" | undefined;

/**
 * Reads the draft. A setting this build does not know stays in it when a loaded version has the same one, because a
 * newer API published it. Any other is a mistake in the draft.
 */
export function parseDraftSettings(raw: string, history?: ConfigHistory): ProductSettings | undefined {
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const parsed = keepUnknownFields(productSettingsSchema).safeParse(decoded, { jitless: true });
  if (!parsed.success) return undefined;
  const fromApi = new Set(
    history?.versions.flatMap(({ settings }) => unknownFieldPaths(productSettingsSchema, settings)),
  );
  const unknown = unknownFieldPaths(productSettingsSchema, decoded);
  return unknown.every((path) => fromApi.has(path)) ? parsed.data : undefined;
}

export function initialSettingsFrom(history: ConfigHistory): ProductSettings {
  const active = history.versions.find((entry) => entry.version === history.activeVersion);
  return active?.settings ?? history.versions[0]?.settings ?? defaultProductSettings;
}

export function defaultRollbackTarget(history: ConfigHistory): string {
  const target = history.versions.find((entry) => entry.version !== history.activeVersion) ?? history.versions[0];
  return target === undefined ? "" : String(target.version);
}

function outcomeFeedback(copy: PublicCopy, outcome: ConfigCommandOutcome, deliveredTitle: string): Feedback {
  return {
    variant: outcome.status === "delivered" ? "success" : "warning",
    title:
      outcome.status === "delivered"
        ? deliveredTitle
        : formatCopy(copy.staffConsolePendingDeliveryMessage, { version: outcome.resultingVersion }),
    ...(outcome.replayed ? { body: copy.staffConsoleReplayedMessage } : {}),
  };
}

function errorTitle(copy: PublicCopy, refusal: CatalogRefusal | undefined) {
  if (refusal === undefined) return copy.staffConsoleActionErrorMessage;
  return refusal.reason === "price_mismatch"
    ? formatCopy(copy.staffConsolePriceError, { offer: refusal.offer })
    : copy.staffConsoleDodoUnavailable;
}

function mapActionError(
  copy: PublicCopy,
  result: StaffCommonError,
  retry: () => Promise<void>,
): { feedback?: Feedback; reverification?: PendingReverification } {
  if (result.kind === "signed-out") return { feedback: { variant: "signed-out" } };
  if (result.kind === "not-found") {
    return { feedback: { variant: "destructive", title: copy.staffConsoleActionNotFoundMessage } };
  }
  const ref = result.requestId === undefined ? {} : { requestId: result.requestId };
  if (result.kind === "rate-limited") return { feedback: { variant: "rate-limited", ...ref, retry } };
  if (result.kind === "conflict") return { feedback: { variant: "conflict", ...ref } };
  if (result.kind === "reverification-required") return { reverification: { ...ref, retry } };
  return { feedback: { variant: "destructive", title: errorTitle(copy, result.catalogRefusal), ...ref } };
}

export function useStaffActionRunner(copy: PublicCopy) {
  const [busy, setBusy] = useState<BusyAction>(undefined);
  const [feedback, setFeedback] = useState<Feedback | undefined>(undefined);
  const [reverification, setReverification] = useState<PendingReverification | undefined>(undefined);
  const run = async <T>(
    kind: NonNullable<BusyAction>,
    execute: () => Promise<T>,
    onDone: (value: T) => StaffCommonError | undefined,
  ) => {
    const retry = () => run(kind, execute, onDone);
    setBusy(kind);
    setFeedback(undefined);
    setReverification(undefined);
    const value = await execute();
    setBusy(undefined);
    const error = onDone(value);
    if (error === undefined) return;
    const mapped = mapActionError(copy, error, retry);
    setFeedback(mapped.feedback);
    setReverification(mapped.reverification);
  };
  return { busy, feedback, reverification, setFeedback, setReverification, run };
}

export function executePublish(
  runner: ReturnType<typeof useStaffActionRunner>,
  copy: PublicCopy,
  payload: ConfigPublishRequest,
  onSuccess: (version: number) => void,
) {
  return runner.run(
    "publish",
    () => publishConfig(payload),
    (result) => {
      if (result.kind !== "ok") return result;
      const title = formatCopy(copy.staffConsolePublishedMessage, { version: result.data.resultingVersion });
      runner.setFeedback(outcomeFeedback(copy, result.data, title));
      onSuccess(result.data.resultingVersion);
      return undefined;
    },
  );
}

export function executeRollback(
  runner: ReturnType<typeof useStaffActionRunner>,
  copy: PublicCopy,
  payload: ConfigRollbackRequest,
  onSuccess: () => void,
) {
  const reason = payload.reason.trim();
  if (reason.length === 0) {
    return runner.setFeedback({ variant: "destructive", title: copy.staffConsoleRollbackReasonRequired });
  }
  return runner.run(
    "rollback",
    () => rollbackConfig({ ...payload, reason }),
    (result) => {
      if (result.kind !== "ok") return result;
      const title = formatCopy(copy.staffConsoleRolledBackMessage, {
        sourceVersion: result.data.sourceVersion ?? payload.sourceVersion,
        version: result.data.resultingVersion,
      });
      runner.setFeedback(outcomeFeedback(copy, result.data, title));
      onSuccess();
      return undefined;
    },
  );
}

export function executeRepair(runner: ReturnType<typeof useStaffActionRunner>, copy: PublicCopy) {
  return runner.run(
    "repair",
    () => repairConfigDelivery(),
    (result) => {
      if (result.kind !== "ok") return result;
      const { status, targetVersion } = result.data;
      runner.setFeedback({
        variant: status === "delivered" ? "success" : "warning",
        title: formatCopy(
          status === "delivered" ? copy.staffConsoleRepairedMessage : copy.staffConsoleRepairPendingMessage,
          { version: targetVersion },
        ),
      });
      return undefined;
    },
  );
}

export function executeReadiness(runner: ReturnType<typeof useStaffActionRunner>, copy: PublicCopy) {
  return runner.run(
    "readiness",
    () => checkReadiness(),
    (result) => {
      if (result.kind === "ready") {
        runner.setFeedback({ variant: "success", title: copy.staffConsoleReadinessReadyMessage });
        return undefined;
      }
      if (result.kind === "unavailable") {
        runner.setFeedback({ variant: "destructive", title: copy.staffConsoleReadinessUnavailableMessage });
        return undefined;
      }
      return result;
    },
  );
}

export function executeReview(
  runner: ReturnType<typeof useStaffActionRunner>,
  settings: ProductSettings,
  onReview: (review: ConfigReviewResponse) => void,
) {
  return runner.run(
    "review",
    () => reviewConfig({ settings }),
    (result) => {
      if (result.kind !== "ok") return result;
      onReview(result.data);
      return undefined;
    },
  );
}
