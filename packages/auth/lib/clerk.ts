/// <reference lib="dom" />

import { narrowBudget, safeFetch, type HttpBudget } from "@acme/http";
import { verifyToken } from "@clerk/backend";
import { z } from "zod";
import {
  createWorkspaceAuth,
  providerSubjectSchema,
  type AccountDirectory,
  type StaffMembershipCheck,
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
  /** How long a minted customer workspace session lasts. */
  lifetimeSeconds: number;
  /** How long a minted staff workspace session and its host cookie last. Staff sessions never renew. */
  staffLifetimeSeconds: number;
  /** Maximum age of a customer's Clerk session before re-authentication is required. */
  customerMaxAgeSeconds: number;
  /** Checks whether an internal user holds any staff permission. */
  isStaff?: StaffMembershipCheck | undefined;
  now?: () => Date;
};

type VerifyTokenOptions = { allowExpired?: boolean };

type ClerkEmailMutationResult = { ok: true } | { ok: false; reason: "rejected" | "unavailable" };
type ClerkEmailCreateResult = { ok: true; id: string } | { ok: false; reason: "rejected" | "unavailable" };
type ClerkEmailVerificationStatus = "verified" | "incorrect" | "expired" | "unavailable";

type ClerkSessionProvider = {
  verify(token: string, options?: VerifyTokenOptions): Promise<unknown>;
  session(id: string): Promise<unknown>;
  sessionsForUser(userId: string): Promise<unknown>;
  mint(id: string, expiresInSeconds: number): Promise<unknown>;
  revoke(id: string): Promise<unknown>;
  user?(id: string): Promise<unknown>;
  createEmailAddress?(userId: string, emailAddress: string): Promise<ClerkEmailCreateResult>;
  prepareEmailVerification?(emailAddressId: string): Promise<ClerkEmailMutationResult>;
  attemptEmailVerification?(emailAddressId: string, code: string): Promise<ClerkEmailVerificationStatus>;
  updateEmailAddress?(emailAddressId: string, params: { primary: boolean }): Promise<boolean>;
  deleteEmailAddress?(emailAddressId: string): Promise<boolean>;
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
  iat: z.number().int().positive().optional(),
  nbf: z.number().int().positive().optional(),
});
const sessionSchema = z.object({
  status: z.string(),
  user_id: z.string(),
  created_at: z.number().int().positive().optional(),
});
const sessionListLimit = 100;
const maxSessionListPages = 10;
const sessionListItemSchema = z.object({
  id: z.string().regex(/^sess_[a-zA-Z0-9]+$/u),
  status: z.string(),
  user_id: z.string(),
});
const sessionListSchema = z.object({
  data: z.array(sessionListItemSchema),
  total_count: z.number().int().nonnegative(),
});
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
const firstFactorClaimsSchema = z.object({
  iat: z.int().positive(),
  fva: z.tuple([z.int().nonnegative(), z.int().min(-1)]),
});
const secondFactorClaimsSchema = z.object({
  iat: z.int().positive(),
  fva: z.tuple([z.int().min(-1), z.int().nonnegative()]),
});
const clerkErrorBodySchema = z.object({ errors: z.array(z.object({ code: z.string() })).min(1) });
const clerkEmailVerificationBodySchema = z.object({
  verification: clerkVerificationSchema,
});
const expiredVerificationCodes = new Set(["verification_expired", "verification_failed"]);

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

function readFactorAge(claims: unknown, now: Date, index: 0 | 1): number | undefined {
  const schema = index === 0 ? firstFactorClaimsSchema : secondFactorClaimsSchema;
  const parsed = schema.safeParse(claims);
  if (!parsed.success) return undefined;
  // Clerk reports factor ages in minutes at issuance. A replayed token must still age.
  const elapsedSeconds = now.getTime() / 1_000 - parsed.data.iat;
  return elapsedSeconds >= 0 ? parsed.data.fva[index] * 60 + elapsedSeconds : undefined;
}

function readClerkErrorCode(body: unknown): string | undefined {
  const parsed = clerkErrorBodySchema.safeParse(body);
  return parsed.success ? parsed.data.errors[0]?.code : undefined;
}

function isOkStatus(status: number): boolean {
  return status >= 200 && status < 300;
}

function isClientRejection(status: number): boolean {
  return status === 400 || status === 422;
}

async function clerkApiMutation(
  options: ClerkCredentials,
  path: string,
  method: "POST" | "PATCH" | "DELETE",
  json?: Record<string, unknown>,
): Promise<{ status: number; body: unknown } | undefined> {
  const result = await safeFetch(`${options.apiBaseUrl}/${path}`, {
    ...narrowBudget(options.http, options),
    method,
    headers: { authorization: `Bearer ${options.secretKey}` },
    raw: true,
    observe: true,
    ...(json === undefined ? {} : { json }),
  });
  if (result.isErr()) {
    options.onProviderFailure();
    return undefined;
  }
  const text = new TextDecoder().decode(result.value.bytes);
  let body: unknown;
  try {
    body = text.length > 0 ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }
  return { status: result.value.status, body };
}

function isRevokedForUser(response: unknown, subject: string): boolean {
  const revoked = sessionSchema.safeParse(response);
  return revoked.success && revoked.data.status === "revoked" && revoked.data.user_id === subject;
}

async function revokeAllForUser(provider: ClerkSessionProvider, currentSid: string, subject: string) {
  const seen = new Set<string>();
  const revokeIfUnseen = async (id: string) => {
    seen.add(id);
    return isRevokedForUser(await provider.revoke(id), subject);
  };
  let allRevoked = true;
  let drained = false;
  for (let page = 0; page < maxSessionListPages; page += 1) {
    const list = sessionListSchema.safeParse(await provider.sessionsForUser(subject));
    if (!list.success || list.data.data.some((item) => item.user_id !== subject)) return false;
    const pending = list.data.data.filter((item) => item.status === "active" && !seen.has(item.id));
    for (const item of pending) {
      if (!(await revokeIfUnseen(item.id))) allRevoked = false;
    }
    const { data, total_count: totalCount } = list.data;
    if (data.length < sessionListLimit || totalCount <= data.length) {
      drained = true;
      break;
    }
    if (!allRevoked || pending.length === 0) return false;
  }
  if (!drained) return false;
  if (!seen.has(currentSid) && !(await revokeIfUnseen(currentSid))) allRevoked = false;
  return allRevoked;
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

function isTokenExpiredError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "reason" in error && error.reason === "token-expired";
}

export function createClerkSessionProvider(options: ClerkCredentials): ClerkSessionProvider {
  return {
    async verify(token, verifyOptions) {
      const base = {
        jwtKey: options.jwtKey,
        issuer: options.issuer,
        authorizedParties: [options.workspaceOrigin],
      };
      try {
        return await verifyToken(token, base);
      } catch (error) {
        if (verifyOptions?.allowExpired === true && isTokenExpiredError(error)) {
          try {
            // Re-verify signature, issuer, azp, sub and aud while allowing a past exp.
            // activeSession enforces nbf and iat against the injected clock.
            return await verifyToken(token, { ...base, clockSkewInMs: Math.max(0, Date.now()) });
          } catch {
            options.onInvalidToken();
            return undefined;
          }
        }
        options.onInvalidToken();
        return undefined;
      }
    },
    session: (id) => clerkApi(options, `sessions/${id}`, sessionSchema),
    sessionsForUser: (userId) =>
      clerkApi(
        options,
        `sessions?user_id=${encodeURIComponent(userId)}&status=active&paginated=true&limit=${sessionListLimit}`,
        sessionListSchema,
      ),
    mint: (id, expiresInSeconds) =>
      clerkApi(options, `sessions/${id}/tokens`, mintedTokenSchema, { expires_in_seconds: expiresInSeconds }),
    revoke: (id) => clerkApi(options, `sessions/${id}/revoke`, sessionSchema, {}),
    user: (id) => clerkApi(options, `users/${encodeURIComponent(id)}`, clerkUserSchema),
    async createEmailAddress(userId, emailAddress) {
      const response = await clerkApiMutation(options, "email_addresses", "POST", {
        user_id: userId,
        email_address: emailAddress,
        verified: false,
        primary: false,
      });
      if (response === undefined) return { ok: false, reason: "unavailable" };
      if (isOkStatus(response.status)) {
        const parsed = clerkEmailAddressSchema.safeParse(response.body);
        if (parsed.success) return { ok: true, id: parsed.data.id };
      }
      if (isClientRejection(response.status)) return { ok: false, reason: "rejected" };
      options.onProviderFailure();
      return { ok: false, reason: "unavailable" };
    },
    async prepareEmailVerification(emailAddressId) {
      const response = await clerkApiMutation(
        options,
        `email_addresses/${encodeURIComponent(emailAddressId)}/prepare_verification`,
        "POST",
        { strategy: "email_code" },
      );
      if (response === undefined) return { ok: false, reason: "unavailable" };
      if (isOkStatus(response.status)) return { ok: true };
      if (isClientRejection(response.status)) return { ok: false, reason: "rejected" };
      options.onProviderFailure();
      return { ok: false, reason: "unavailable" };
    },
    async attemptEmailVerification(emailAddressId, code) {
      const response = await clerkApiMutation(
        options,
        `email_addresses/${encodeURIComponent(emailAddressId)}/attempt_verification`,
        "POST",
        { code },
      );
      if (response === undefined) return "unavailable";
      if (isOkStatus(response.status)) {
        const parsed = clerkEmailVerificationBodySchema.safeParse(response.body);
        const status = parsed.success ? parsed.data.verification?.status : undefined;
        if (status === "verified") return "verified";
        if (status === "expired" || status === "failed") return "expired";
        if (status === "unverified") return "incorrect";
      }
      if (isClientRejection(response.status)) {
        const errorCode = readClerkErrorCode(response.body) ?? "";
        if (errorCode === "form_code_incorrect") return "incorrect";
        if (expiredVerificationCodes.has(errorCode)) return "expired";
      }
      options.onProviderFailure();
      return "unavailable";
    },
    async updateEmailAddress(emailAddressId, params) {
      const response = await clerkApiMutation(
        options,
        `email_addresses/${encodeURIComponent(emailAddressId)}`,
        "PATCH",
        params,
      );
      if (response !== undefined && isOkStatus(response.status)) return true;
      if (response !== undefined) options.onProviderFailure();
      return false;
    },
    async deleteEmailAddress(emailAddressId) {
      const response = await clerkApiMutation(
        options,
        `email_addresses/${encodeURIComponent(emailAddressId)}`,
        "DELETE",
      );
      if (response !== undefined && isOkStatus(response.status)) return true;
      if (response !== undefined) options.onProviderFailure();
      return false;
    },
  };
}

export function createClerkWorkspaceAuth(
  options: WorkspaceSessionOptions,
  provider: ClerkSessionProvider,
  accounts: AccountDirectory,
): WorkspaceAuth {
  const now = options.now ?? (() => new Date());

  function remainingCustomerMaxAgeSeconds(
    sessionCreatedAtMs: number | undefined,
    iatSeconds: number | undefined,
    current: Date,
    allowMissingStart: boolean,
  ): number | undefined {
    const startedAtMs = sessionCreatedAtMs ?? (iatSeconds !== undefined ? iatSeconds * 1_000 : undefined);
    if (startedAtMs === undefined) {
      return allowMissingStart ? options.customerMaxAgeSeconds : undefined;
    }
    const ageSeconds = (current.getTime() - startedAtMs) / 1_000;
    if (ageSeconds < 0 || ageSeconds >= options.customerMaxAgeSeconds) return undefined;
    const remaining = Math.floor(options.customerMaxAgeSeconds - ageSeconds);
    return remaining > 0 ? remaining : undefined;
  }

  async function activeSession(token: string, browserSession: boolean, current: Date, allowExpired = false) {
    const verifiedClaims = await provider.verify(token, allowExpired ? { allowExpired: true } : undefined);
    const claims = claimsSchema.safeParse(verifiedClaims);
    if (!claims.success || claims.data.iss !== options.issuer) return undefined;
    const { azp, sid, sub, exp, iat, nbf } = claims.data;
    if (azp === undefined ? browserSession : azp !== options.workspaceOrigin) return undefined;
    const nowSeconds = current.getTime() / 1_000;
    // Check expiry against our clock in addition to the provider SDK before contacting Clerk or the database.
    if (!allowExpired && exp <= nowSeconds) return undefined;
    // When bypassing Clerk's exp check during renewal, still enforce nbf and iat against our clock.
    if (allowExpired && ((nbf !== undefined && nbf > nowSeconds) || (iat !== undefined && iat > nowSeconds))) {
      return undefined;
    }
    const session = sessionSchema.safeParse(await provider.session(sid));
    if (!session.success || session.data.status !== "active" || session.data.user_id !== sub) return undefined;
    return {
      sid,
      identity: { provider: "clerk" as const, subject: sub },
      expiresAt: new Date(exp * 1_000),
      iat,
      sessionCreatedAtMs: session.data.created_at,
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
      const firstFactorAgeSeconds = readFactorAge(session.verifiedClaims, current, 0);
      const secondFactorAgeSeconds = readFactorAge(session.verifiedClaims, current, 1);
      return {
        userId: account.userId,
        tenantId: account.tenantId,
        sessionExpiresAt: session.expiresAt,
        ...(firstFactorAgeSeconds === undefined ? {} : { firstFactorAgeSeconds }),
        ...(secondFactorAgeSeconds === undefined ? {} : { secondFactorAgeSeconds }),
      };
    },
    async exchange(token) {
      const current = now();
      const session = await activeSession(token, true, current);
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
      if ((await options.isStaff?.(account.userId)) === true) {
        const minted = mintedTokenSchema.safeParse(await provider.mint(session.sid, options.staffLifetimeSeconds));
        return minted.success
          ? { token: minted.data.jwt, maxAgeSeconds: options.staffLifetimeSeconds }
          : undefined;
      }
      const remainingMaxAge = remainingCustomerMaxAgeSeconds(
        session.sessionCreatedAtMs,
        session.iat,
        current,
        true,
      );
      if (remainingMaxAge === undefined) return undefined;
      const tokenLifetime = Math.min(options.lifetimeSeconds, remainingMaxAge);
      const minted = mintedTokenSchema.safeParse(await provider.mint(session.sid, tokenLifetime));
      return minted.success ? { token: minted.data.jwt, maxAgeSeconds: remainingMaxAge } : undefined;
    },
    async renew(token) {
      const current = now();
      const session = await activeSession(token, false, current, true);
      if (session === undefined) return undefined;
      const remainingMaxAge = remainingCustomerMaxAgeSeconds(
        session.sessionCreatedAtMs,
        session.iat,
        current,
        false,
      );
      if (remainingMaxAge === undefined) return undefined;
      const account = await accounts.resolve(session.identity);
      if (account === undefined) return undefined;
      // Staff sessions never renew; this rule is fixed in code.
      if ((await options.isStaff?.(account.userId)) === true) return undefined;
      const tokenLifetime = Math.min(options.lifetimeSeconds, remainingMaxAge);
      const minted = mintedTokenSchema.safeParse(await provider.mint(session.sid, tokenLifetime));
      if (!minted.success) return undefined;
      const expiresAt = new Date(current.getTime() + tokenLifetime * 1_000).toISOString();
      return { token: minted.data.jwt, expiresAt, maxAgeSeconds: remainingMaxAge };
    },
    async revoke(token) {
      const session = await activeSession(token, false, now());
      if (session === undefined) return false;
      return isRevokedForUser(await provider.revoke(session.sid), session.identity.subject);
    },
    async revokeAll(token) {
      const session = await activeSession(token, false, now());
      if (session === undefined) return false;
      return revokeAllForUser(provider, session.sid, session.identity.subject);
    },
    async profile(token) {
      const session = await activeSession(token, false, now());
      if (session === undefined || provider.user === undefined) return undefined;
      return toAccountProfile(await provider.user(session.identity.subject));
    },
    async startEmailChange(token, rawEmail) {
      const session = await activeSession(token, false, now());
      if (
        session === undefined ||
        provider.user === undefined ||
        provider.createEmailAddress === undefined ||
        provider.prepareEmailVerification === undefined
      ) {
        return { kind: "unavailable" };
      }
      const parsedUser = clerkUserSchema.safeParse(await provider.user(session.identity.subject));
      if (!parsedUser.success) return { kind: "unavailable" };
      const normalizedEmail = rawEmail.trim().toLowerCase();
      const existing = parsedUser.data.email_addresses.find(
        (entry) => entry.email_address.toLowerCase() === normalizedEmail,
      );
      if (existing?.verification?.status === "verified") return { kind: "rejected" };
      let emailAddressId = existing?.id;
      if (emailAddressId === undefined) {
        const created = await provider.createEmailAddress(session.identity.subject, normalizedEmail);
        if (!created.ok) return { kind: created.reason };
        emailAddressId = created.id;
      }
      const prepared = await provider.prepareEmailVerification(emailAddressId);
      if (!prepared.ok) return { kind: prepared.reason };
      return { kind: "verification-sent", email: normalizedEmail };
    },
    async completeEmailChange(token, rawEmail, code) {
      const session = await activeSession(token, false, now());
      if (
        session === undefined ||
        provider.user === undefined ||
        provider.attemptEmailVerification === undefined ||
        provider.updateEmailAddress === undefined ||
        provider.deleteEmailAddress === undefined
      ) {
        return { kind: "unavailable" };
      }
      const parsedUser = clerkUserSchema.safeParse(await provider.user(session.identity.subject));
      if (!parsedUser.success) return { kind: "unavailable" };
      const normalizedEmail = rawEmail.trim().toLowerCase();
      const oldPrimaryId = parsedUser.data.primary_email_address_id;
      const pending = parsedUser.data.email_addresses.find(
        (entry) => entry.email_address.toLowerCase() === normalizedEmail,
      );
      if (pending === undefined) return { kind: "expired" };
      if (pending.id === oldPrimaryId) return { kind: "unavailable" };
      const verification = await provider.attemptEmailVerification(pending.id, code.trim());
      if (verification !== "verified") return { kind: verification };
      if (!(await provider.updateEmailAddress(pending.id, { primary: true }))) return { kind: "unavailable" };
      if (oldPrimaryId !== null && oldPrimaryId !== undefined) {
        if (!(await provider.deleteEmailAddress(oldPrimaryId))) return { kind: "unavailable" };
      }
      const profile = toAccountProfile(await provider.user(session.identity.subject));
      return profile === undefined ? { kind: "unavailable" } : { kind: "updated", profile };
    },
  });
}
