/// <reference lib="dom" />

import { verifyToken } from "@clerk/backend";
import {
  clerkApi,
  clerkUserSchema,
  isTokenExpiredError,
  maxClockSkewMs,
  mintedTokenSchema,
  sessionListSchema,
  sessionSchema,
  type ClerkCredentials,
  type ClerkSessionProvider,
  type WorkspaceSessionOptions,
} from "./clerk-api.ts";
import {
  completeEmailChangeFlow,
  createClerkEmailProviderMethods,
  startEmailChangeFlow,
} from "./clerk-email-change.ts";
import { readFactorAge, toAccountProfile } from "./clerk-profile.ts";
import { reverifyStaffSession } from "./clerk-reverification.ts";
import {
  customerSessionExpired,
  exchangeWorkspaceSession,
  renewWorkspaceSession,
  revokeAllForUser,
  revokeForUser,
  verifyActiveSession,
} from "./clerk-sessions.ts";
import { createWorkspaceAuth, type AccountDirectory, type WorkspaceAuth } from "./workspace-session.ts";

export function createClerkSessionProvider(options: ClerkCredentials): ClerkSessionProvider {
  const clock = options.now ?? (() => new Date());
  const base = {
    jwtKey: options.jwtKey,
    issuer: options.issuer,
    authorizedParties: [options.workspaceOrigin],
  };
  return {
    async verify(token, verifyOptions) {
      try {
        return await verifyToken(token, base);
      } catch (error) {
        if (verifyOptions?.allowExpired !== true || !isTokenExpiredError(error)) {
          options.onInvalidToken();
          return undefined;
        }
        try {
          // Re-verify signature, issuer, azp, sub and aud while allowing a past exp.
          // verifyActiveSession enforces nbf and iat against the injected clock.
          return await verifyToken(token, { ...base, clockSkewInMs: maxClockSkewMs(clock) });
        } catch {
          options.onInvalidToken();
          return undefined;
        }
      }
    },
    session: (id) => clerkApi(options, `sessions/${id}`, sessionSchema),
    sessionsForUser: (userId) =>
      clerkApi(
        options,
        `sessions?user_id=${encodeURIComponent(userId)}&status=active&paginated=true&limit=${options.listPageSize}`,
        sessionListSchema,
      ),
    mint: (id, expiresInSeconds) =>
      clerkApi(options, `sessions/${id}/tokens`, mintedTokenSchema, { expires_in_seconds: expiresInSeconds }),
    revoke: (id) => clerkApi(options, `sessions/${id}/revoke`, sessionSchema, {}),
    user: (id) => clerkApi(options, `users/${encodeURIComponent(id)}`, clerkUserSchema),
    ...createClerkEmailProviderMethods(options),
  };
}

async function verifyPrincipal(
  options: WorkspaceSessionOptions,
  provider: ClerkSessionProvider,
  accounts: AccountDirectory,
  params: { token: string; current: Date },
) {
  const session = await verifyActiveSession(options, provider, {
    token: params.token,
    browserSession: false,
    current: params.current,
  });
  const account = session === undefined ? undefined : await accounts.resolve(session.identity);
  if (session === undefined || account === undefined) return undefined;
  if (
    customerSessionExpired(session, params.current, options.customerMaxAgeSeconds) &&
    (await options.isStaff?.(account.userId)) !== true
  )
    return undefined;
  const firstFactorAgeSeconds = readFactorAge(session.verifiedClaims, params.current, 0);
  const secondFactorAgeSeconds = readFactorAge(session.verifiedClaims, params.current, 1);
  return {
    userId: account.userId,
    tenantId: account.tenantId,
    sessionExpiresAt: session.expiresAt,
    ...(firstFactorAgeSeconds === undefined ? {} : { firstFactorAgeSeconds }),
    ...(secondFactorAgeSeconds === undefined ? {} : { secondFactorAgeSeconds }),
  };
}

async function readAccountProfile(provider: ClerkSessionProvider, subject: string, avatarOrigin: string) {
  return provider.user === undefined ? undefined : toAccountProfile(await provider.user(subject), avatarOrigin);
}

export function createClerkWorkspaceAuth(
  options: WorkspaceSessionOptions,
  provider: ClerkSessionProvider,
  accounts: AccountDirectory,
): WorkspaceAuth {
  const now = options.now ?? (() => new Date());
  const active = (token: string, browserSession = false) =>
    verifyActiveSession(options, provider, { token, browserSession, current: now() });
  const withSession = sessionActions(active);

  return createWorkspaceAuth({
    check: async (token) => (await active(token)) !== undefined,
    verify: (token) => verifyPrincipal(options, provider, accounts, { token, current: now() }),
    exchange: (token) => exchangeWorkspaceSession(options, provider, accounts, { token, current: now() }),
    renew: (token) => renewWorkspaceSession(options, provider, accounts, { token, current: now() }),
    reverify: (token, browserToken) =>
      reverifyStaffSession(options, provider, accounts, { token, browserToken, now }),
    revoke: (token) => withSession(token, false, (subject, sid) => revokeForUser(provider, sid, subject)),
    revokeAll: (token) =>
      withSession(token, false, (subject, sid) => revokeAllForUser(options, provider, sid, subject)),
    profile: (token) =>
      withSession(token, undefined, (subject) => readAccountProfile(provider, subject, options.avatarOrigin)),
    startEmailChange: (token, rawEmail) =>
      withSession(token, { kind: "unavailable" as const }, (subject) =>
        startEmailChangeFlow(provider, subject, rawEmail),
      ),
    completeEmailChange: (token, rawEmail, code) =>
      withSession(token, { kind: "unavailable" as const }, (subject) =>
        completeEmailChangeFlow(provider, {
          subject,
          rawEmail,
          code,
          avatarOrigin: options.avatarOrigin,
          onEmailCleanupFailure: options.onEmailCleanupFailure,
        }),
      ),
  });
}

function sessionActions(active: (token: string) => ReturnType<typeof verifyActiveSession>) {
  return async <T>(token: string, fallback: T, run: (subject: string, sid: string) => Promise<T>) => {
    const session = await active(token);
    return session === undefined ? fallback : run(session.identity.subject, session.sid);
  };
}
