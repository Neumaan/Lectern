/// <reference lib="dom" />

import { safeFetch } from "@acme/http";
import { verifyToken } from "@clerk/backend";
import { z } from "zod";
import { createWorkspaceAuth, workspaceSessionLifetimeSeconds, type WorkspaceAuth } from "./workspace-session.ts";

type ClerkWorkspaceOptions = {
  issuer: string;
  workspaceOrigin: string;
};

type ClerkCredentials = ClerkWorkspaceOptions & {
  jwtKey: string;
  secretKey: string;
  onInvalidToken: () => void;
  onProviderFailure: () => void;
};

type ClerkSessionProvider = {
  verify(token: string): Promise<unknown>;
  session(id: string): Promise<unknown>;
  mint(id: string, expiresInSeconds: number): Promise<unknown>;
};

const claimsSchema = z.object({
  iss: z.string(),
  // Clerk omits the authorized party on tokens it mints for the backend, and its own verifier
  // then skips the party check. Browser sessions always carry it.
  azp: z.string().optional(),
  sts: z.literal("active").optional(),
  sid: z.string().regex(/^sess_[a-zA-Z0-9]+$/u),
  sub: z.string().min(1),
});
const sessionSchema = z.object({ status: z.string(), user_id: z.string() });
const mintedTokenSchema = z.object({ jwt: z.string() });

async function clerkSessionApi<T>(
  options: ClerkCredentials,
  path: string,
  schema: z.ZodType<T>,
  json?: Record<string, unknown>,
) {
  const result = await safeFetch(`https://api.clerk.com/v1/sessions/${path}`, {
    headers: {
      authorization: `Bearer ${options.secretKey}`,
      // The live lookup must see revocations even while a session token is still valid.
      ...(json === undefined ? { "cache-control": "no-cache, no-store" } : {}),
    },
    schema,
    deadlineMs: 1500,
    maxAttempts: 1,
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
  };
}

export function createClerkWorkspaceAuth(
  options: ClerkWorkspaceOptions,
  provider: ClerkSessionProvider,
): WorkspaceAuth {
  async function activeSession(token: string, browserSession: boolean) {
    const claims = claimsSchema.safeParse(await provider.verify(token));
    if (!claims.success || claims.data.iss !== options.issuer) return undefined;
    const { azp, sid, sub } = claims.data;
    if (azp === undefined ? browserSession : azp !== options.workspaceOrigin) return undefined;
    const session = sessionSchema.safeParse(await provider.session(sid));
    return session.success && session.data.status === "active" && session.data.user_id === sub ? sid : undefined;
  }

  return createWorkspaceAuth({
    verify: async (token) => (await activeSession(token, false)) !== undefined,
    async exchange(token) {
      const session = await activeSession(token, true);
      if (session === undefined) return undefined;
      const minted = mintedTokenSchema.safeParse(await provider.mint(session, workspaceSessionLifetimeSeconds));
      return minted.success
        ? { token: minted.data.jwt, maxAgeSeconds: workspaceSessionLifetimeSeconds }
        : undefined;
    },
  });
}
