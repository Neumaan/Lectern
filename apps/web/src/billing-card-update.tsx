import type { CardUpdateRefusal } from "@acme/api-contract";
import type { PublicCopy } from "@acme/config";
import { Button } from "@acme/ui";
import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";
import { useRestoredPage } from "./billing-focus.ts";
import { BillingProblemAlert } from "./billing-problem-alert.tsx";
import { billingOverviewQueryKey, createWorkspaceAccountClient, workspaceClient } from "./workspace-client.ts";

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
  return (
    <BillingProblemAlert
      copy={copy}
      error={cardUpdate.error}
      fallbackMessage={copy.billingUpdateCardErrorMessage}
      onRetry={cardUpdate.retry}
      refusal={cardUpdate.refusal}
      refusalCopy={refusalCopy}
    />
  );
}
