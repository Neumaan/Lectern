import type { CardUpdateRefusal } from "@acme/api-contract";
import { BILLING_SIGN_IN_PATH, type PublicCopy } from "@acme/config";
import { Alert, Button } from "@acme/ui";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { billingOverviewQueryKey, createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";
import { AccountErrorAlert } from "./workspace-recovery.tsx";

function useRestoredPage(unlock: () => void) {
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) unlock();
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [unlock]);
}

/** Asks Dodo for a hosted card update page and redirects back to billing. Lectern never handles card details. */
export function useCardUpdate() {
  const requestKeyRef = useRef<string | undefined>(undefined);
  const { mutate, reset, ...update } = useMutation(
    {
      mutationFn: async (): Promise<CardUpdateRefusal | undefined> => {
        const requestKey = requestKeyRef.current ?? crypto.randomUUID();
        requestKeyRef.current = requestKey;
        const result = await createWorkspaceAccountClient().billing.card.update({ requestKey });
        if (result.status === "open") {
          window.location.assign(result.url);
          return undefined;
        }
        requestKeyRef.current = undefined;
        void workspaceClient.queryClient.invalidateQueries({ queryKey: billingOverviewQueryKey });
        return result.reason;
      },
    },
    workspaceClient.queryClient,
  );
  useRestoredPage(reset);
  const refusal = update.data;
  return {
    start: () => mutate(),
    opening: update.isPending || (update.isSuccess && refusal === undefined),
    refusal,
    error: update.error,
    retry: () => mutate(),
  };
}

export type CardUpdate = ReturnType<typeof useCardUpdate>;

const refusalCopy = {
  unavailable: "billingUpdateCardUnavailableMessage",
  no_subscription: "billingUpdateCardNoSubscriptionMessage",
  subscription_ended: "billingUpdateCardEndedMessage",
} as const satisfies Record<CardUpdateRefusal, keyof PublicCopy>;

function focusReason(node: HTMLElement | null) {
  node?.focus();
}

export function UpdateCardAction({ cardUpdate, copy }: { cardUpdate: CardUpdate; copy: PublicCopy }) {
  return (
    <div className="mb-6">
      <Button
        disabled={cardUpdate.opening}
        focusableWhenDisabled
        onClick={cardUpdate.start}
        type="button"
        variant="outline"
      >
        {cardUpdate.opening ? copy.billingUpdateCardPending : copy.billingUpdateCardLabel}
      </Button>
      {cardUpdate.opening && <output className="sr-only">{copy.billingUpdateCardPending}</output>}
    </div>
  );
}

export function CardUpdateProblem({ cardUpdate, copy }: { cardUpdate: CardUpdate; copy: PublicCopy }) {
  const { error, refusal, retry } = cardUpdate;
  if (error === null && refusal === undefined) return null;
  return (
    <div className="mb-6" ref={focusReason} tabIndex={-1}>
      {refusal === undefined ? (
        <AccountErrorAlert
          copy={copy}
          error={error}
          fallbackMessage={copy.billingUpdateCardErrorMessage}
          onRetry={retry}
          signInHref={BILLING_SIGN_IN_PATH}
        />
      ) : (
        <Alert className="mt-6" title={copy[refusalCopy[refusal]]} variant="destructive" />
      )}
    </div>
  );
}
