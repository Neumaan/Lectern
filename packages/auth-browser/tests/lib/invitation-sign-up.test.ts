import { expect, test } from "vitest";
import { invitationTickets } from "../../../../tests/fakes/clerk-sign-up.ts";
import { createClerkSignIn } from "../../index.ts";

test("reports an unavailable invitation flow when the provider client cannot load", async () => {
  const callbackUrl = "https://workspace.lectern.test/sign-in/google";
  const { acceptInvitation } = createClerkSignIn("pk_test_invalid", callbackUrl, { deadlineMs: 1500 });
  await expect(acceptInvitation(invitationTickets.valid)).resolves.toEqual({ kind: "unavailable" });
});
