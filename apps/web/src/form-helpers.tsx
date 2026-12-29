import type { PublicCopy } from "@acme/config";
import { Alert } from "@acme/ui";
import { AccountErrorAlert } from "./workspace-recovery.tsx";

export type FormSaveState =
  | { kind: "idle" }
  | { kind: "saved" }
  | { kind: "validation"; message: string }
  | { kind: "failed"; error: unknown; message: string };

export function SaveOutcomeAlert({
  copy,
  saveState,
  savedMessage,
  onRetry,
}: {
  copy: PublicCopy;
  saveState: FormSaveState;
  savedMessage: string;
  onRetry: () => void;
}) {
  if (saveState.kind === "saved") return <Alert title={savedMessage} variant="success" />;
  if (saveState.kind === "validation") return <Alert title={saveState.message} variant="destructive" />;
  if (saveState.kind !== "failed") return null;
  return (
    <AccountErrorAlert copy={copy} error={saveState.error} fallbackMessage={saveState.message} onRetry={onRetry} />
  );
}

export function CountedFieldFooter({
  errorId,
  countId,
  errorMessage,
  counterText,
  overLimit,
}: {
  errorId: string;
  countId: string;
  errorMessage: string | null;
  counterText: string;
  overLimit: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 text-sm">
      {errorMessage === null ? (
        <span />
      ) : (
        <p className="text-destructive" id={errorId}>
          {errorMessage}
        </p>
      )}
      <span
        aria-live="polite"
        className={overLimit ? "shrink-0 text-destructive" : "shrink-0 text-muted-foreground"}
        id={countId}
      >
        {counterText}
      </span>
    </div>
  );
}
