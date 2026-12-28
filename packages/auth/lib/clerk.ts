/// <reference lib="dom" />

import { narrowBudget, safeFetch, type HttpBudget } from "@acme/http";
import { verifyToken } from "@clerk/backend";
import { z } from "zod";
import {
  createWorkspaceAuth,
  providerSubjectSchema,
  type AccountDirectory,
  type WorkspaceAuth,
} from "./workspace-session.ts";

type ClerkWorkspaceOptions = {
  issuer: string;
  workspaceOrigin: string;
};

/** The Clerk settings of one environment, named as `parseProvidersEnv(env).clerk` names them. */
type ClerkApiSettings = {
  apiBaseUrl: string;
  deadlineMs: number;
  maxAttempts: number;
  /** The process HTTP budget. The Clerk deadline and attempts narrow it. */
  http: HttpBudget;
};

type ClerkCredentials = ClerkWorkspaceOptions &
  ClerkApiSettings & {
    jwtKey: string;
    secretKey: string;
    onInvalidToken: () => void;
    onProviderFailure: () => void;
  };

type WorkspaceSessionOptions = ClerkWorkspaceOptions & {
  /** How long a minted workspace session and its host cookie last. */
  lifetimeSeconds: number;
  now?: () => Date;
};

type ClerkSessionProvider = {
  verify(token: string): Promise<unknown>;
  session(id: string): Promise<unknown>;
  mint(id: string, expiresInSeconds: number): Promise<unknown>;
  revoke(id: string): Promise<unknown>;
};

const claimsSchema = z.object({
  iss: z.string(),
  // Clerk omits the authorized party on tokens it mints for the backend, and its own verifier
  // then skips the party check. Browser sessions always carry it.
  azp: z.string().optional(),
  sts: z.literal("active").optional(),
  sid: z.string().regex(/^sess_[a-zA-Z0-9]+$/u),
  sub: providerSubjectSchema,
  exp: z.number().int().positive(),
});
const sessionSchema = z.object({ status: z.string(), user_id: z.string() });
const mintedTokenSchema = z.object({ jwt: z.string() });
const factorClaimsSchema = z.object({
  iat: z.int().positive(),
  fva: z.tuple([z.int().min(-1), z.int().nonnegative()]),
});

function readSecondFactorAge(claims: unknown, now: Date): number | undefined {
  const parsed = factorClaimsSchema.safeParse(claims);
  if (!parsed.success) return undefined;
  // Clerk reports factor ages in minutes at issuance. A replayed token must still age.
  const elapsedSeconds = now.getTime() / 1_000 - parsed.data.iat;
  return elapsedSeconds >= 0 ? parsed.data.fva[1] * 60 + elapsedSeconds : undefined;
}

async function clerkSessionApi<T>(
  options: ClerkCredentials,
  path: string,
  schema: z.ZodType<T>,
  json?: Record<string, unknown>,
) {
  // The token mint is a POST, so it gets one attempt whatever the budget allows (see canRetryMethod).
  const result = await safeFetch(`${options.apiBaseUrl}/sessions/${path}`, {
    ...narrowBudget(options.http, options),
    headers: {
      authorization: `Bearer ${options.secretKey}`,
      // The live lookup must see revocations even while a session token is still valid.
      ...(json === undefined ? { "cache-control": "no-cache, no-store" } : {}),
    },
    schema,
    ...(json === undefined ? {} : { method: "POST" as const, json }),
  });
  if (result.isOk()) return result.value;
  options.onProviderFailure();
  return undefined;
}

export function createClerkSessionProvider(options: ClerkCredentials): ClerkSessionProvider {
  return {
    async verify(token) {
      try {
        return await verifyToken(token, {
          jwtKey: options.jwtKey,
          issuer: options.issuer,
          authorizedParties: [options.workspaceOrigin],
        });
      } catch {
        options.onInvalidToken();
        return undefined;
      }
    },
    session: (id) => clerkSessionApi(options, id, sessionSchema),
    mint: (id, expiresInSeconds) =>
      clerkSessionApi(options, `${id}/tokens`, mintedTokenSchema, { expires_in_seconds: expiresInSeconds }),
    revoke: (id) => clerkSessionApi(options, `${id}/revoke`, sessionSchema, {}),
  };
}

export function createClerkWorkspaceAuth(
  options: WorkspaceSessionOptions,
  provider: ClerkSessionProvider,
  accounts: AccountDirectory,
): WorkspaceAuth {
  const now = options.now ?? (() => new Date());

  async function activeSession(token: string, browserSession: boolean, current: Date) {
    const verifiedClaims = await provider.verify(token);
    const claims = claimsSchema.safeParse(verifiedClaims);
    if (!claims.success || claims.data.iss !== options.issuer) return undefined;
    const { azp, sid, sub, exp } = claims.data;
    if (azp === undefined ? browserSession : azp !== options.workspaceOrigin) return undefined;
    // Check expiry against our clock in addition to the provider SDK before contacting Clerk or the database.
    if (exp <= current.getTime() / 1_000) return undefined;
    const session = sessionSchema.safeParse(await provider.session(sid));
    if (!session.success || session.data.status !== "active" || session.data.user_id !== sub) return undefined;
    return {
      sid,
      identity: { provider: "clerk" as const, subject: sub },
      expiresAt: new Date(exp * 1_000),
      verifiedClaims,
    };
  }

  return createWorkspaceAuth({
    check: async (token) => (await activeSession(token, false, now())) !== undefined,
    async verify(token) {
      const current = now();
      const session = await activeSession(token, false, current);
      if (session === undefined) return undefined;
      const account = await accounts.resolve(session.identity);
      if (account === undefined) return undefined;
      const secondFactorAgeSeconds = readSecondFactorAge(session.verifiedClaims, current);
      return {
        userId: account.userId,
        tenantId: account.tenantId,
        sessionExpiresAt: session.expiresAt,
        ...(secondFactorAgeSeconds === undefined ? {} : { secondFactorAgeSeconds }),
      };
    },
    async exchange(token) {
      const session = await activeSession(token, true, now());
      if (session === undefined) return undefined;
      // The first verified sign-in creates the account, so sign-up and sign-in share this path.
      await accounts.provision(session.identity);
      const minted = mintedTokenSchema.safeParse(await provider.mint(session.sid, options.lifetimeSeconds));
      return minted.success ? { token: minted.data.jwt, maxAgeSeconds: options.lifetimeSeconds } : undefined;
    },
    async revoke(token) {
      const session = await activeSession(token, false, now());
      if (session === undefined) return false;
      const revoked = sessionSchema.safeParse(await provider.revoke(session.sid));
      return (
        revoked.success && revoked.data.status === "revoked" && revoked.data.user_id === session.identity.subject
      );
    },
  });
}
