import type { AccountProfile, WorkspaceAuth } from "@acme/auth";
import { UpstreamFailure } from "@acme/errors";

/** The signed-in owner's profile from the sign-in provider. It throws when the provider cannot answer. */
export async function readVerifiedProfile(
  auth: WorkspaceAuth | undefined,
  authorization: string | undefined,
): Promise<AccountProfile> {
  const profile = await auth?.profile(authorization);
  if (profile === undefined) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
  return profile;
}

/** The verified sign-in address. An account without one cannot buy, because Dodo's receipts would reach nobody. */
export async function readVerifiedAddress(
  auth: WorkspaceAuth | undefined,
  authorization: string | undefined,
): Promise<string> {
  const { email } = await readVerifiedProfile(auth, authorization);
  if (email === null) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: false });
  return email;
}
