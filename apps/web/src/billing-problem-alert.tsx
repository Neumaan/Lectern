import { BILLING_SIGN_IN_PATH, type PublicCopy } from "@acme/config";
import { Alert } from "@acme/ui";
import { focusReason } from "./billing-focus.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";

type BillingProblemAlertProps<TRefusal extends string> = {
  copy: PublicCopy;
  error: Error | null;
  refusal: TRefusal | undefined;
  refusalCopy: Readonly<Record<TRefusal, keyof PublicCopy>>;
  fallbackMessage: string;
  onRetry: () => void;
};

export function BillingProblemAlert<TRefusal extends string>({
  copy,
  error,
  refusal,
  refusalCopy,
  fallbackMessage,
  onRetry,
}: BillingProblemAlertProps<TRefusal>) {
  if (error === null && refusal === undefined) return null;
  return (
    <div className="mb-6" ref={focusReason} tabIndex={-1}>
      {refusal === undefined ? (
        <AccountErrorAlert
          copy={copy}
          error={error}
          fallbackMessage={fallbackMessage}
          onRetry={onRetry}
          signInHref={BILLING_SIGN_IN_PATH}
        />
      ) : (
        <Alert className="mt-6" title={copy[refusalCopy[refusal]]} variant="destructive" />
      )}
    </div>
  );
}
