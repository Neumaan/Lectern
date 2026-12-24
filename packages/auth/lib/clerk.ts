import { safeFetch } from "@acme/http";
import { verifyToken } from "@clerk/backend";
import { z } from "zod";
import { createWorkspaceAuth } from "./workspace-session.ts";

type ClerkWorkspaceOptions = {
  jwtKey: string;
  secretKey: string;
  issuer: string;
  workspaceOrigin: string;
  onProviderFailure: () => void;
};

const sessionId = z.string().regex(/^sess_[a-zA-Z0-9]+$/u);
const sessionSchema = z.object({ status: z.string(), user_id: z.string() });

export function createClerkWorkspaceAuth(options: ClerkWorkspaceOptions) {
  return createWorkspaceAuth(async (token) => {
    const claims = await verifyToken(token, {
      jwtKey: options.jwtKey,
      authorizedParties: [options.workspaceOrigin],
    }).catch(() => undefined);
    if (
      claims?.iss !== options.issuer ||
      claims.azp !== options.workspaceOrigin ||
      (claims.sts !== undefined && claims.sts !== "active")
    ) {
      return false;
    }
    const id = sessionId.safeParse(claims.sid);
    if (!id.success) return false;

    const session = await safeFetch(`https://api.clerk.com/v1/sessions/${id.data}`, {
      headers: { authorization: `Bearer ${options.secretKey}` },
      schema: sessionSchema,
      deadlineMs: 1500,
      maxAttempts: 1,
    });
    if (session.isErr()) {
      options.onProviderFailure();
      return false;
    }
    return session.value.status === "active" && session.value.user_id === claims.sub;
  });
}
