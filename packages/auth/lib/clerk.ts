/// <reference lib="dom" />

import { narrowBudget, safeFetch, type HttpBudget } from "@acme/http";
import { verifyToken } from "@clerk/backend";
import { z } from "zod";
import {
  createWorkspaceAuth,
  providerSubjectSchema,
  type AccountDirectory,
  type AccountProfile,
  type LinkedMethod,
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
  user?(id: string): Promise<unknown>;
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
const googleAvatarOrigin = "https://lh3.googleusercontent.com";
const clerkVerificationSchema = z.object({ status: z.string() }).nullable().optional();
const clerkEmailAddressSchema = z.object({
  id: z.string(),
  email_address: z.string().min(1),
  verification: clerkVerificationSchema,
});
const clerkExternalAccountSchema = z.object({
  provider: z.string(),
  first_name: z.string().nullable().optional(),
  last_name: z.string().nullable().optional(),
  avatar_url: z.string().nullable().optional(),
  image_url: z.string().nullable().optional(),
  verification: clerkVerificationSchema,
});
const clerkUserSchema = z.object({
  primary_email_address_id: z.string().nullable().optional(),
  email_addresses: z.array(clerkEmailAddressSchema).default([]),
  external_accounts: z.array(clerkExternalAccountSchema).default([]),
});
const factorClaimsSchema = z.object({
  iat: z.int().positive(),
  fva: z.tuple([z.int().min(-1), z.int().nonnegative()]),
});

function googleAvatarUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const parsed = URL.parse(raw);
  return parsed && parsed.protocol === "https:" && parsed.origin === googleAvatarOrigin ? parsed.href : null;
}

function toAccountProfile(raw: unknown): AccountProfile | undefined {
  const parsed = clerkUserSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const user = parsed.data;
  const primaryEmail = user.email_addresses.find(
    (entry) => entry.id === user.primary_email_address_id && entry.verification?.status === "verified",
  );
  const googleAccount = user.external_accounts.find(
    (entry) =>
      (entry.provider === "oauth_google" || entry.provider === "google") &&
      entry.verification?.status === "verified",
  );
  const linkedMethods: LinkedMethod[] = [];
  if (primaryEmail !== undefined) linkedMethods.push("email");
  if (googleAccount !== undefined) linkedMethods.push("google");
  const nameParts = [googleAccount?.first_name?.trim(), googleAccount?.last_name?.trim()].filter(
    (part): part is string => Boolean(part),
  );
  const googleName = nameParts.length > 0 ? nameParts.join(" ") : null;
  const avatarUrl = googleAvatarUrl(googleAccount?.avatar_url) ?? googleAvatarUrl(googleAccount?.image_url);
  return {
    email: primaryEmail?.email_address ?? null,
    avatarUrl,
    linkedMethods,
    googleName,
  };
}

function readSecondFactorAge(claims: unknown, now: Date): number | undefined {
  const parsed = factorClaimsSchema.safeParse(claims);
  if (!parsed.success) return undefined;
  // Clerk reports factor ages in minutes at issuance. A replayed token must still age.
  const elapsedSeconds = now.getTime() / 1_000 - parsed.data.iat;
  return elapsedSeconds >= 0 ? parsed.data.fva[1] * 60 + elapsedSeconds : undefined;
}

async function clerkApi<T>(
  options: ClerkCredentials,
  path: string,
  schema: z.ZodType<T>,
  json?: Record<string, unknown>,
) {
  // The token mint is a POST, so it gets one attempt whatever the budget allows (see canRetryMethod).
  const result = await safeFetch(`${options.apiBaseUrl}/${path}`, {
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
    session: (id) => clerkApi(options, `sessions/${id}`, sessionSchema),
    mint: (id, expiresInSeconds) =>
      clerkApi(options, `sessions/${id}/tokens`, mintedTokenSchema, { expires_in_seconds: expiresInSeconds }),
    user: (id) => clerkApi(options, `users/${encodeURIComponent(id)}`, clerkUserSchema),
  };
}

export function createClerkWorkspaceAuth(
  options: WorkspaceSessionOptions,
  provider: ClerkSessionProvider,
  accounts: AccountDirectory,
): WorkspaceAuth {
  const now = options.now ?? (() => new Date());

  async function activeSession(token: string, browserSession: boolean) {
    const verifiedClaims = await provider.verify(token);
    const claims = claimsSchema.safeParse(verifiedClaims);
    if (!claims.success || claims.data.iss !== options.issuer) return undefined;
    const { azp, sid, sub, exp } = claims.data;
    if (azp === undefined ? browserSession : azp !== options.workspaceOrigin) return undefined;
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
    check: async (token) => (await activeSession(token, false)) !== undefined,
    async verify(token) {
      const session = await activeSession(token, false);
      if (session === undefined) return undefined;
      const account = await accounts.resolve(session.identity);
      if (account === undefined) return undefined;
      const secondFactorAgeSeconds = readSecondFactorAge(session.verifiedClaims, now());
      return {
        userId: account.userId,
        tenantId: account.tenantId,
        sessionExpiresAt: session.expiresAt,
        ...(secondFactorAgeSeconds === undefined ? {} : { secondFactorAgeSeconds }),
      };
    },
    async exchange(token) {
      const session = await activeSession(token, true);
      if (session === undefined) return undefined;
      // The first verified sign-in creates the account, so sign-up and sign-in share this path.
      const existing = accounts.seedDisplayName ? await accounts.resolve(session.identity) : undefined;
      const account = existing ?? (await accounts.provision(session.identity));
      if (existing === undefined && accounts.seedDisplayName !== undefined && provider.user !== undefined) {
        const profile = toAccountProfile(await provider.user(session.identity.subject));
        if (profile?.googleName !== null && profile?.googleName !== undefined) {
          await accounts.seedDisplayName(account, profile.googleName);
        }
      }
      const minted = mintedTokenSchema.safeParse(await provider.mint(session.sid, options.lifetimeSeconds));
      return minted.success ? { token: minted.data.jwt, maxAgeSeconds: options.lifetimeSeconds } : undefined;
    },
    async profile(token) {
      const session = await activeSession(token, false);
      if (session === undefined || provider.user === undefined) return undefined;
      return toAccountProfile(await provider.user(session.identity.subject));
    },
  });
}
