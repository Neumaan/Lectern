/// <reference lib="dom" />

import { safeFetch } from "@acme/http";
import { verifyToken } from "@clerk/backend";
import { z } from "zod";
import { createWorkspaceAuth } from "./workspace-session.ts";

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
};

const claimsSchema = z.object({
  iss: z.string(),
  azp: z.string(),
  sts: z.literal("active").optional(),
  sid: z.string().regex(/^sess_[a-zA-Z0-9]+$/u),
  sub: z.string().min(1),
});
const sessionSchema = z.object({ status: z.string(), user_id: z.string() });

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
    async session(id) {
      const session = await safeFetch(`https://api.clerk.com/v1/sessions/${id}`, {
        headers: { authorization: `Bearer ${options.secretKey}` },
        schema: sessionSchema,
        deadlineMs: 1500,
        maxAttempts: 1,
      });
      if (session.isOk()) return session.value;
      options.onProviderFailure();
      return undefined;
    },
  };
}

export function createClerkWorkspaceAuth(options: ClerkWorkspaceOptions, provider: ClerkSessionProvider) {
  return createWorkspaceAuth(async (token) => {
    const claims = claimsSchema.safeParse(await provider.verify(token));
    if (!claims.success || claims.data.iss !== options.issuer || claims.data.azp !== options.workspaceOrigin) {
      return false;
    }
    const session = sessionSchema.safeParse(await provider.session(claims.data.sid));
    return session.success && session.data.status === "active" && session.data.user_id === claims.data.sub;
  });
}
