import {
  activate,
  endEarlierSession,
  providerError,
  type CodeAttempt,
  type SessionClient,
} from "./email-challenge.ts";

export type InvitationClient = SessionClient & {
  client?: { signUp?: { create(params: { strategy: "ticket"; ticket: string }): CodeAttempt } } | undefined;
};

type InvitationResult =
  | { kind: "signed-in"; sessionToken: string }
  | { kind: "invitation-refused" | "unavailable" };

export type AcceptInvitation = (ticket: string) => Promise<InvitationResult>;

const refusals = new Set([
  "invitation_account_exists",
  "invitation_already_accepted",
  "revoked_invitation",
  "ticket_expired_code",
  "ticket_invalid_code",
]);

async function redeem(clerk: InvitationClient, ticket: string) {
  await endEarlierSession(clerk);
  const attempt = await clerk.client?.signUp?.create({ strategy: "ticket", ticket });
  return attempt?.status === "complete" ? attempt.createdSessionId : null;
}

/** Clerk verifies the invited address when it accepts the ticket. */
export function createInvitationSignUp(load: () => Promise<InvitationClient>): AcceptInvitation {
  let accepted: { ticket: string; session: string } | undefined;
  return async (ticket) => {
    try {
      const clerk = await load();
      // A retry after a failed activation or workspace handoff still uses the verified session.
      const session = accepted?.ticket === ticket ? accepted.session : await redeem(clerk, ticket);
      if (!session) return { kind: "unavailable" };
      accepted = { ticket, session };
      return await activate(clerk, session);
    } catch (error) {
      return { kind: refusals.has(providerError(error) ?? "") ? "invitation-refused" : "unavailable" };
    }
  };
}
