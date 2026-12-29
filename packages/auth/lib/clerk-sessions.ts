/// <reference lib="dom" />

import {
  claimsSchema,
  mintedTokenSchema,
  providerUnavailable,
  requireProviderAnswer,
  sessionListSchema,
  sessionSchema,
  type ClerkSessionProvider,
  type WorkspaceSessionOptions,
} from "./clerk-api.ts";
import { toAccountProfile } from "./clerk-profile.ts";
import type {
  AccountDirectory,
  ProviderSubject,
  WorkspaceSessionGrant,
  WorkspaceSessionRenewResult,
} from "./workspace-session.ts";

export type ActiveSession = {
  sid: string;
  identity: { provider: "clerk"; subject: ProviderSubject };
  expiresAt: Date;
  iat: number | undefined;
  sessionCreatedAtMs: number | undefined;
  verifiedClaims: unknown;
};

/** Whether a revoke left no usable session. The provider answers `null` for a session it no longer has. */
function isRevokedForUser(response: unknown, subject: string): boolean {
  if (response === null) return true;
  const revoked = sessionSchema.safeParse(response);
  return revoked.success && revoked.data.status === "revoked" && revoked.data.user_id === subject;
}

/** Ends one session, or fails so the caller never reports a live session as ended. */
export async function revokeForUser(provider: ClerkSessionProvider, sid: string, subject: string): Promise<true> {
  if (!isRevokedForUser(await provider.revoke(sid), subject)) throw providerUnavailable();
  return true;
}

async function revokePage(
  provider: ClerkSessionProvider,
  pageSize: number,
  subject: string,
  seen: Set<string>,
): Promise<{ ok: boolean; drained: boolean; progressed: boolean }> {
  const list = sessionListSchema.safeParse(await provider.sessionsForUser(subject));
  if (!list.success || list.data.data.some((item) => item.user_id !== subject)) {
    return { ok: false, drained: false, progressed: false };
  }
  const pending = list.data.data.filter((item) => item.status === "active" && !seen.has(item.id));
  let ok = true;
  for (const item of pending) {
    seen.add(item.id);
    if (!isRevokedForUser(await provider.revoke(item.id), subject)) ok = false;
  }
  const drained = list.data.data.length < pageSize || list.data.total_count <= list.data.data.length;
  return { ok, drained, progressed: pending.length > 0 };
}

type SessionPages = Pick<WorkspaceSessionOptions, "listPageSize" | "listMaxPages">;

async function tryRevokeAllForUser(
  pages: SessionPages,
  provider: ClerkSessionProvider,
  currentSid: string,
  subject: string,
): Promise<boolean> {
  const seen = new Set<string>();
  let allRevoked = true;
  let drained = false;
  for (let page = 0; page < pages.listMaxPages; page += 1) {
    const step = await revokePage(provider, pages.listPageSize, subject, seen);
    if (!step.ok) allRevoked = false;
    if (step.drained) {
      drained = true;
      break;
    }
    if (!allRevoked || !step.progressed) return false;
  }
  if (!drained) return false;
  if (!seen.has(currentSid)) {
    seen.add(currentSid);
    if (!isRevokedForUser(await provider.revoke(currentSid), subject)) allRevoked = false;
  }
  return allRevoked;
}

/** Ends every session of the user. It tries them all, then fails if any session may still be live. */
export async function revokeAllForUser(
  pages: SessionPages,
  provider: ClerkSessionProvider,
  currentSid: string,
  subject: string,
): Promise<true> {
  if (!(await tryRevokeAllForUser(pages, provider, currentSid, subject))) throw providerUnavailable();
  return true;
}

/**
 * How long a customer may still stay signed in. Without a known start, an exchange counts from now, and a
 * renewal, which passes no `unknownStart`, is refused.
 */
function remainingCustomerMaxAgeSeconds(
  session: ActiveSession,
  current: Date,
  customerMaxAgeSeconds: number,
  unknownStart?: number,
): number | undefined {
  const ageSeconds = sessionAgeSeconds(session, current) ?? unknownStart;
  if (ageSeconds === undefined) return undefined;
  if (ageSeconds < 0 || ageSeconds >= customerMaxAgeSeconds) return undefined;
  const remaining = Math.floor(customerMaxAgeSeconds - ageSeconds);
  return remaining > 0 ? remaining : undefined;
}

export function sessionAgeSeconds(session: ActiveSession, current: Date): number | undefined {
  const startedAt = session.sessionCreatedAtMs ?? (session.iat === undefined ? undefined : session.iat * 1_000);
  return startedAt === undefined ? undefined : (current.getTime() - startedAt) / 1_000;
}

export function customerSessionExpired(session: ActiveSession, current: Date, maxAgeSeconds: number): boolean {
  return (sessionAgeSeconds(session, current) ?? 0) >= maxAgeSeconds;
}

function claimsMatchWindow(
  data: { exp: number; iat?: number | undefined; nbf?: number | undefined },
  nowSeconds: number,
  allowExpired: boolean,
): boolean {
  // Check expiry against our clock in addition to the provider SDK before contacting Clerk or the database.
  if (!allowExpired) return data.exp > nowSeconds;
  // When bypassing Clerk's exp check during renewal, still enforce nbf and iat against our clock.
  const futureNbf = data.nbf !== undefined && data.nbf > nowSeconds;
  const futureIat = data.iat !== undefined && data.iat > nowSeconds;
  return !futureNbf && !futureIat;
}

export async function verifyActiveSession(
  options: WorkspaceSessionOptions,
  provider: ClerkSessionProvider,
  params: { token: string; browserSession: boolean; current: Date; allowExpired?: boolean },
): Promise<ActiveSession | undefined> {
  const allowExpired = params.allowExpired === true;
  const verifiedClaims = await provider.verify(params.token, allowExpired ? { allowExpired: true } : undefined);
  const claims = claimsSchema.safeParse(verifiedClaims);
  if (!claims.success || claims.data.iss !== options.issuer) return undefined;
  const { azp, sid, sub, exp, iat } = claims.data;
  const validParty = azp === undefined ? !params.browserSession : azp === options.workspaceOrigin;
  if (!validParty || !claimsMatchWindow(claims.data, params.current.getTime() / 1_000, allowExpired)) {
    return undefined;
  }
  const session = sessionSchema.safeParse(requireProviderAnswer(await provider.session(sid)));
  if (!session.success || session.data.status !== "active" || session.data.user_id !== sub) return undefined;
  return {
    sid,
    identity: { provider: "clerk", subject: sub },
    expiresAt: new Date(exp * 1_000),
    iat,
    sessionCreatedAtMs: session.data.created_at,
    verifiedClaims,
  };
}

async function resolveOrProvisionForExchange(
  options: WorkspaceSessionOptions,
  provider: ClerkSessionProvider,
  accounts: AccountDirectory,
  identity: ActiveSession["identity"],
) {
  // The first verified sign-in creates the account, so sign-up and sign-in share this path.
  const existing = accounts.seedDisplayName ? await accounts.resolve(identity) : undefined;
  const account = existing ?? (await accounts.provision(identity));
  if (existing === undefined && accounts.seedDisplayName !== undefined && provider.user !== undefined) {
    const profile = toAccountProfile(await provider.user(identity.subject), options.avatarOrigin);
    if (profile?.googleName) await accounts.seedDisplayName(account, profile.googleName);
  }
  return account;
}

export async function exchangeWorkspaceSession(
  options: WorkspaceSessionOptions,
  provider: ClerkSessionProvider,
  accounts: AccountDirectory,
  params: { token: string; current: Date },
): Promise<WorkspaceSessionGrant | undefined> {
  const { token, current } = params;
  const session = await verifyActiveSession(options, provider, { token, browserSession: true, current });
  if (session === undefined) return undefined;
  const account = await resolveOrProvisionForExchange(options, provider, accounts, session.identity);
  if ((await options.isStaff?.(account.userId)) === true) {
    const sessionAge = sessionAgeSeconds(session, current);
    if (sessionAge === undefined || sessionAge < 0) return undefined;
    const remaining = Math.floor(options.staffLifetimeSeconds - sessionAge);
    if (remaining <= 0) return undefined;
    const minted = mintedTokenSchema.safeParse(requireProviderAnswer(await provider.mint(session.sid, remaining)));
    return minted.success ? { token: minted.data.jwt, maxAgeSeconds: remaining } : undefined;
  }
  const remainingMaxAge = remainingCustomerMaxAgeSeconds(session, current, options.customerMaxAgeSeconds, 0);
  if (remainingMaxAge === undefined) return undefined;
  const tokenLifetime = Math.min(options.lifetimeSeconds, remainingMaxAge);
  const minted = mintedTokenSchema.safeParse(
    requireProviderAnswer(await provider.mint(session.sid, tokenLifetime)),
  );
  return minted.success ? { token: minted.data.jwt, maxAgeSeconds: remainingMaxAge } : undefined;
}

export async function renewWorkspaceSession(
  options: WorkspaceSessionOptions,
  provider: ClerkSessionProvider,
  accounts: AccountDirectory,
  params: { token: string; current: Date },
): Promise<WorkspaceSessionRenewResult> {
  const { token, current } = params;
  const session = await verifyActiveSession(options, provider, {
    token,
    browserSession: false,
    current,
    allowExpired: true,
  });
  if (session === undefined) return undefined;
  const account = await accounts.resolve(session.identity);
  if (account === undefined) return undefined;
  if ((await options.isStaff?.(account.userId)) === true) return { failure: "staff_non_renewable" };
  if (customerSessionExpired(session, current, options.customerMaxAgeSeconds)) {
    return { failure: "max_age_reached" };
  }
  const remainingMaxAge = remainingCustomerMaxAgeSeconds(session, current, options.customerMaxAgeSeconds);
  if (remainingMaxAge === undefined) return undefined;
  const tokenLifetime = Math.min(options.lifetimeSeconds, remainingMaxAge);
  const minted = mintedTokenSchema.safeParse(
    requireProviderAnswer(await provider.mint(session.sid, tokenLifetime)),
  );
  if (!minted.success) return undefined;
  const expiresAt = new Date(current.getTime() + tokenLifetime * 1_000).toISOString();
  return { token: minted.data.jwt, expiresAt, maxAgeSeconds: remainingMaxAge };
}
