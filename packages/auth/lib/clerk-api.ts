/// <reference lib="dom" />

import { UpstreamFailure } from "@acme/errors";
import { narrowBudget, safeFetch, type HttpBudget } from "@acme/http";
import { z } from "zod";
import { providerSubjectSchema, type StaffMembershipCheck } from "./workspace-session.ts";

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

export type ClerkCredentials = ClerkWorkspaceOptions &
  ClerkApiSettings & {
    jwtKey: string;
    secretKey: string;
    onInvalidToken: () => void;
    onProviderFailure: () => void;
    now?: () => Date;
    /** How many active sessions one read lists. */
    listPageSize: number;
  };

export type WorkspaceSessionOptions = ClerkWorkspaceOptions & {
  /** How long a minted customer workspace session lasts. */
  lifetimeSeconds: number;
  /** How long a minted staff workspace session and its host cookie last. Staff sessions never renew. */
  staffLifetimeSeconds: number;
  /** Maximum age of a customer's Clerk session before re-authentication is required. */
  customerMaxAgeSeconds: number;
  /** Signing out everywhere reads the active sessions in pages of `listPageSize`, at most `listMaxPages` of them. */
  listPageSize: number;
  listMaxPages: number;
  /** The one origin a Google avatar may come from. */
  avatarOrigin: string;
  /** Checks whether an internal user holds any staff permission. */
  isStaff?: StaffMembershipCheck | undefined;
  /** Maximum second-factor age accepted when updating evidence for a staff session. */
  staffSecondFactorMaxAgeSeconds?: number | undefined;
  /** Called if deleting the old primary email fails after the new primary email has already been promoted. */
  onEmailCleanupFailure?: (() => void) | undefined;
  now?: () => Date;
};

type VerifyTokenOptions = { allowExpired?: boolean };

type ClerkEmailMutationResult = { ok: true } | { ok: false; reason: "rejected" | "unavailable" };
type ClerkEmailCreateResult = { ok: true; id: string } | { ok: false; reason: "rejected" | "unavailable" };
export type ClerkEmailVerificationStatus = "verified" | "incorrect" | "expired" | "unavailable";

/**
 * What the identity provider answers. A lookup returns `null` for a record the provider does not have, and
 * `undefined` when the provider gave no usable answer, so an outage is never mistaken for an ended session.
 */
export type ClerkSessionProvider = {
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

export const claimsSchema = z.object({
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
export const sessionSchema = z.object({
  status: z.string(),
  user_id: z.string(),
  created_at: z.number().int().positive().optional(),
});
const sessionListItemSchema = z.object({
  id: z.string().regex(/^sess_[a-zA-Z0-9]+$/u),
  status: z.string(),
  user_id: z.string(),
});
export const sessionListSchema = z.object({
  data: z.array(sessionListItemSchema),
  total_count: z.number().int().nonnegative(),
});
export const mintedTokenSchema = z.object({ jwt: z.string() });
const clerkVerificationSchema = z.object({ status: z.string() }).nullable().optional();
export const clerkEmailAddressSchema = z.object({
  id: z.string(),
  email_address: z.string().min(1),
  verification: clerkVerificationSchema,
  /** The linked accounts, such as Google, that this address belongs to. */
  linked_to: z.array(z.object({ type: z.string() })).default([]),
});
const clerkExternalAccountSchema = z.object({
  provider: z.string(),
  first_name: z.string().nullable().optional(),
  last_name: z.string().nullable().optional(),
  avatar_url: z.string().nullable().optional(),
  image_url: z.string().nullable().optional(),
  verification: clerkVerificationSchema,
});
export const clerkUserSchema = z.object({
  primary_email_address_id: z.string().nullable().optional(),
  email_addresses: z.array(clerkEmailAddressSchema).default([]),
  external_accounts: z.array(clerkExternalAccountSchema).default([]),
});
const clerkErrorBodySchema = z.object({ errors: z.array(z.object({ code: z.string() })).min(1) });
/** The reply to a checked code. An incorrect or expired code is a status, not an error. */
export const clerkEmailVerificationSchema = z.object({ status: z.string() });
/** The reply to a sent code. `expire_at` is in milliseconds. */
export const clerkSentEmailVerificationSchema = z.object({
  id: z.string().min(1),
  expire_at: z.number().int().positive(),
});

/** The identity provider gave no usable answer. The API reports it as temporarily unavailable. */
export function providerUnavailable(): UpstreamFailure {
  return new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
}

/** Returns the provider's answer, or fails when it gave none. */
export function requireProviderAnswer(answer: unknown): unknown {
  if (answer === undefined) throw providerUnavailable();
  return answer;
}

export function isOkStatus(status: number): boolean {
  return status >= 200 && status < 300;
}

export function isClientRejection(status: number): boolean {
  return status === 400 || status === 422;
}

export function readClerkErrorCode(body: unknown): string | undefined {
  const parsed = clerkErrorBodySchema.safeParse(body);
  return parsed.success ? parsed.data.errors[0]?.code : undefined;
}

export function isTokenExpiredError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "reason" in error && error.reason === "token-expired";
}

export function maxClockSkewMs(clock: () => Date): number {
  return Math.max(0, clock().getTime());
}

export async function clerkApi<T>(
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
  if (result.error instanceof UpstreamFailure && result.error.status === 404) return null;
  options.onProviderFailure();
  return undefined;
}

export async function clerkApiMutation(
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
  if (text.length === 0) return { status: result.value.status, body: undefined };
  try {
    return { status: result.value.status, body: JSON.parse(text) };
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    // Malformed 2xx bodies indicate a broken upstream reply and must report a provider failure.
    if (isOkStatus(result.value.status)) {
      options.onProviderFailure();
      return undefined;
    }
    return { status: result.value.status, body: undefined };
  }
}
