import type { z } from "zod";
import {
  claimsSchema,
  mintedTokenSchema,
  requireProviderAnswer,
  type ClerkSessionProvider,
  type WorkspaceSessionOptions,
} from "./clerk-api.ts";
import { readFactorAge } from "./clerk-profile.ts";
import { sessionAgeSeconds, verifyActiveSession } from "./clerk-sessions.ts";
import type { AccountDirectory, WorkspaceSessionGrant } from "./workspace-session.ts";

type StaffSessionIdentity = { sid: string; subject: string };

function isCurrentBrowserSession(
  claims: z.infer<typeof claimsSchema>,
  options: WorkspaceSessionOptions,
  session: StaffSessionIdentity,
  nowSeconds: number,
) {
  const { iss, azp, sid, sub, exp, nbf } = claims;
  return (
    iss === options.issuer &&
    azp === options.workspaceOrigin &&
    sid === session.sid &&
    sub === session.subject &&
    exp > nowSeconds &&
    (nbf === undefined || nbf <= nowSeconds)
  );
}

async function freshSecondFactor(
  provider: ClerkSessionProvider,
  options: WorkspaceSessionOptions,
  session: StaffSessionIdentity,
  { token, now }: { token: string; now: Date },
) {
  const verified = await provider.verify(token);
  const claims = claimsSchema.safeParse(verified);
  if (!claims.success || !isCurrentBrowserSession(claims.data, options, session, now.getTime() / 1_000))
    return false;
  const age = readFactorAge(verified, now, 1);
  const maxAge = options.staffSecondFactorMaxAgeSeconds;
  return age !== undefined && maxAge !== undefined && age <= maxAge;
}

async function mintReverifiedGrant(
  provider: ClerkSessionProvider,
  sid: string,
  deadline: number,
  now: () => Date,
): Promise<WorkspaceSessionGrant | undefined> {
  const remaining = Math.floor((deadline - now().getTime()) / 1_000);
  if (remaining <= 0) return undefined;
  const minted = mintedTokenSchema.safeParse(requireProviderAnswer(await provider.mint(sid, remaining)));
  const maxAgeSeconds = Math.floor((deadline - now().getTime()) / 1_000);
  return minted.success && maxAgeSeconds > 0 ? { token: minted.data.jwt, maxAgeSeconds } : undefined;
}

export async function reverifyStaffSession(
  options: WorkspaceSessionOptions,
  provider: ClerkSessionProvider,
  accounts: AccountDirectory,
  { token, browserToken, now }: { token: string; browserToken: string; now: () => Date },
): Promise<WorkspaceSessionGrant | undefined> {
  const session = await verifyActiveSession(options, provider, { token, browserSession: false, current: now() });
  if (session === undefined) return undefined;
  const account = await accounts.resolve(session.identity);
  if (account === undefined || (await options.isStaff?.(account.userId)) !== true) return undefined;
  const identity = { sid: session.sid, subject: session.identity.subject };
  if (!(await freshSecondFactor(provider, options, identity, { token: browserToken, now: now() })))
    return undefined;

  const current = now();
  const age = sessionAgeSeconds(session, current);
  if (age === undefined || age < 0) return undefined;
  const deadline = Math.min(
    session.expiresAt.getTime(),
    current.getTime() + (options.staffLifetimeSeconds - age) * 1_000,
  );
  return mintReverifiedGrant(provider, session.sid, deadline, now);
}
