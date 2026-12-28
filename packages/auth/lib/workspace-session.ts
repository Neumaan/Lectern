/// <reference lib="dom" />

import type { TenantId, UserId } from "@acme/ids";
import { z } from "zod";

export const providerSubjectSchema = z.string().min(1).max(255).brand<"ProviderSubject">();
export type ProviderSubject = z.infer<typeof providerSubjectSchema>;
type ProviderIdentity = { readonly provider: "clerk"; readonly subject: ProviderSubject };
type Account = { readonly userId: UserId; readonly tenantId: TenantId };

export const linkedMethodSchema = z.enum(["email", "google"]);
export type LinkedMethod = z.infer<typeof linkedMethodSchema>;

/** Sanitized identity profile read from the provider. Contains no provider identifiers. */
export type AccountProfile = {
  readonly email: string | null;
  readonly avatarUrl: string | null;
  readonly linkedMethods: readonly LinkedMethod[];
  readonly googleName: string | null;
};

/** Maps verified provider identities to internal accounts. */
export type AccountDirectory = {
  resolve(identity: ProviderIdentity): Promise<Account | undefined>;
  provision(identity: ProviderIdentity): Promise<Account>;
  seedDisplayName?(account: Account, displayName: string): Promise<void>;
};

/** Checks whether an internal user holds any staff permission. */
export type StaffMembershipCheck = (userId: UserId) => Promise<boolean>;

export type Principal = Account & {
  readonly sessionExpiresAt: Date;
  readonly firstFactorAgeSeconds?: number;
  readonly secondFactorAgeSeconds?: number;
};

export type StartEmailChangeResult =
  | { readonly kind: "verification-sent"; readonly email: string }
  | { readonly kind: "rejected" }
  | { readonly kind: "unavailable" };

export type CompleteEmailChangeResult =
  | { readonly kind: "updated"; readonly profile: AccountProfile }
  | { readonly kind: "incorrect" | "expired" | "unavailable" };

export const workspaceSessionCookie = "lectern_session";
const sessionTokenPattern = /^[A-Za-z0-9._~-]{1,4096}$/u;

export type WorkspaceSessionGrant = { token: string; maxAgeSeconds: number };
export type WorkspaceSessionRenewGrant = WorkspaceSessionGrant & { expiresAt: string };
export type WorkspaceAuth = {
  /** Accepts a live workspace or browser session at the identity provider. It never reads an account. */
  check(authorization: string | undefined): Promise<boolean>;
  /** The principal of a live session whose account exists, or nothing. */
  verify(authorization: string | undefined): Promise<Principal | undefined>;
  /** Trades a fresh browser session for a workspace session that is stored in the host cookie. */
  exchange(authorization: string | undefined): Promise<WorkspaceSessionGrant | undefined>;
  /** Renews an active customer workspace session up to the maximum age. Never renews staff sessions. */
  renew(authorization: string | undefined): Promise<WorkspaceSessionRenewGrant | undefined>;
  /** Ends the current session at the identity provider. Returns true when revoked. */
  revoke(authorization: string | undefined): Promise<boolean>;
  /** Reads the verified email, Google avatar, linked methods and Google name for a live session. */
  profile(authorization: string | undefined): Promise<AccountProfile | undefined>;
  /** Ends every active session of the current user at the identity provider. Returns true when all are revoked. */
  revokeAll(authorization: string | undefined): Promise<boolean>;
  /** Adds a new email address and sends a verification code for a live session. */
  startEmailChange(authorization: string | undefined, email: string): Promise<StartEmailChangeResult>;
  /** Verifies a pending email code, promotes the address to primary and removes the old primary. */
  completeEmailChange(
    authorization: string | undefined,
    email: string,
    code: string,
  ): Promise<CompleteEmailChangeResult>;
};
type TokenChecks = {
  check(token: string): Promise<boolean>;
  verify(token: string): Promise<Principal | undefined>;
  exchange(token: string): Promise<WorkspaceSessionGrant | undefined>;
  renew(token: string): Promise<WorkspaceSessionRenewGrant | undefined>;
  revoke(token: string): Promise<boolean>;
  profile?(token: string): Promise<AccountProfile | undefined>;
  revokeAll(token: string): Promise<boolean>;
  startEmailChange?(token: string, email: string): Promise<StartEmailChangeResult>;
  completeEmailChange?(token: string, email: string, code: string): Promise<CompleteEmailChangeResult>;
};

function bearerToken(authorization: string | undefined) {
  const token = /^Bearer (.+)$/iu.exec(authorization ?? "")?.[1];
  return token && sessionTokenPattern.test(token) ? token : undefined;
}

export function createWorkspaceAuth(checks: TokenChecks): WorkspaceAuth {
  return {
    async check(authorization) {
      const token = bearerToken(authorization);
      return token ? checks.check(token) : false;
    },
    async verify(authorization) {
      const token = bearerToken(authorization);
      return token ? checks.verify(token) : undefined;
    },
    async exchange(authorization) {
      const token = bearerToken(authorization);
      const grant = token ? await checks.exchange(token) : undefined;
      return grant && sessionTokenPattern.test(grant.token) ? grant : undefined;
    },
    async renew(authorization) {
      const token = bearerToken(authorization);
      const grant = token ? await checks.renew(token) : undefined;
      return grant && sessionTokenPattern.test(grant.token) ? grant : undefined;
    },
    async revoke(authorization) {
      const token = bearerToken(authorization);
      return token ? checks.revoke(token) : false;
    },
    async profile(authorization) {
      const token = bearerToken(authorization);
      return token && checks.profile ? checks.profile(token) : undefined;
    },
    async revokeAll(authorization) {
      const token = bearerToken(authorization);
      return token ? checks.revokeAll(token) : false;
    },
    async startEmailChange(authorization, email) {
      const token = bearerToken(authorization);
      return token && checks.startEmailChange ? checks.startEmailChange(token, email) : { kind: "unavailable" };
    },
    async completeEmailChange(authorization, email, code) {
      const token = bearerToken(authorization);
      return token && checks.completeEmailChange
        ? checks.completeEmailChange(token, email, code)
        : { kind: "unavailable" };
    },
  };
}

export function workspaceCookieAuthorization(cookie: string | undefined): string | undefined {
  const prefix = `${workspaceSessionCookie}=`;
  const matches = cookie
    ?.split(";")
    .map((part) => part.trim())
    .filter((part) => part.startsWith(prefix));
  if (matches?.length !== 1) return undefined;
  const token = matches[0]?.slice(prefix.length);
  return token && sessionTokenPattern.test(token) ? `Bearer ${token}` : undefined;
}

const jwtTimingSchema = z.object({
  iat: z.number().positive(),
  exp: z.number().positive(),
});

/** Untrusted timing hint decoded solely to schedule proactive renewal; the API verifies every claim. */
export function workspaceSessionTiming(
  authorization: string | undefined,
  nowMs: number,
): { remainingSeconds: number; lifetimeSeconds: number } | undefined {
  const token = bearerToken(authorization);
  const parts = token?.split(".");
  const encoded = parts?.length === 3 ? parts[1] : undefined;
  if (encoded === undefined) return undefined;
  try {
    const base64 = encoded.replaceAll("-", "+").replaceAll("_", "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const parsed = jwtTimingSchema.safeParse(JSON.parse(atob(padded)));
    if (!parsed.success || parsed.data.exp <= parsed.data.iat) return undefined;
    return {
      remainingSeconds: parsed.data.exp - nowMs / 1_000,
      lifetimeSeconds: parsed.data.exp - parsed.data.iat,
    };
  } catch {
    return undefined;
  }
}
