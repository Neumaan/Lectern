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

export type Principal = Account & {
  readonly sessionExpiresAt: Date;
  readonly secondFactorAgeSeconds?: number;
};

export const workspaceSessionCookie = "lectern_session";
const sessionTokenPattern = /^[A-Za-z0-9._~-]{1,4096}$/u;

export type WorkspaceSessionGrant = { token: string; maxAgeSeconds: number };
export type WorkspaceAuth = {
  /** Accepts a live workspace or browser session at the identity provider. It never reads an account. */
  check(authorization: string | undefined): Promise<boolean>;
  /** The principal of a live session whose account exists, or nothing. */
  verify(authorization: string | undefined): Promise<Principal | undefined>;
  /** Trades a fresh browser session for a workspace session that is stored in the host cookie. */
  exchange(authorization: string | undefined): Promise<WorkspaceSessionGrant | undefined>;
  /** Reads the verified email, Google avatar, linked methods and Google name for a live session. */
  profile(authorization: string | undefined): Promise<AccountProfile | undefined>;
};
type TokenChecks = {
  check(token: string): Promise<boolean>;
  verify(token: string): Promise<Principal | undefined>;
  exchange(token: string): Promise<WorkspaceSessionGrant | undefined>;
  profile?(token: string): Promise<AccountProfile | undefined>;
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
    async profile(authorization) {
      const token = bearerToken(authorization);
      return token && checks.profile ? checks.profile(token) : undefined;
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
