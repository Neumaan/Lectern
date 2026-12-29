/// <reference lib="dom" />

import type { z } from "zod";
import {
  clerkApiMutation,
  clerkEmailAddressSchema,
  clerkEmailVerificationSchema,
  clerkSentEmailVerificationSchema,
  clerkUserSchema,
  isClientRejection,
  isOkStatus,
  readClerkErrorCode,
  type ClerkCredentials,
  type ClerkEmailVerificationStatus,
  type ClerkSessionProvider,
} from "./clerk-api.ts";
import { toAccountProfile } from "./clerk-profile.ts";
import type { CompleteEmailChangeResult, StartEmailChangeResult } from "./workspace-session.ts";

type ClerkUser = z.infer<typeof clerkUserSchema>;

const expiredVerificationCodes = new Set(["verification_expired", "verification_failed"]);
const verificationStatusMap: Readonly<Record<string, ClerkEmailVerificationStatus>> = {
  verified: "verified",
  expired: "expired",
  failed: "expired",
  unverified: "incorrect",
};

function mapVerificationOk(body: unknown): ClerkEmailVerificationStatus | undefined {
  const parsed = clerkEmailVerificationSchema.safeParse(body);
  return parsed.success ? verificationStatusMap[parsed.data.status] : undefined;
}

function mapVerificationError(body: unknown): ClerkEmailVerificationStatus | undefined {
  const errorCode = readClerkErrorCode(body) ?? "";
  // Clerk accepted this code before a later step failed, so a retry carries on from there.
  if (errorCode === "verification_already_verified") return "verified";
  if (errorCode === "form_code_incorrect") return "incorrect";
  return expiredVerificationCodes.has(errorCode) ? "expired" : undefined;
}

function classifyAttemptResponse(
  options: ClerkCredentials,
  response: { status: number; body: unknown } | undefined,
): ClerkEmailVerificationStatus {
  if (response === undefined) return "unavailable";
  if (isOkStatus(response.status)) {
    const mapped = mapVerificationOk(response.body);
    if (mapped !== undefined) return mapped;
  }
  if (isClientRejection(response.status)) {
    const mapped = mapVerificationError(response.body);
    if (mapped !== undefined) return mapped;
  }
  options.onProviderFailure();
  return "unavailable";
}

async function mutateEmailBoolean(
  options: ClerkCredentials,
  path: string,
  method: "PATCH" | "DELETE",
  json?: Record<string, unknown>,
): Promise<boolean> {
  const response = await clerkApiMutation(options, path, method, json);
  if (response !== undefined && isOkStatus(response.status)) return true;
  if (response !== undefined) options.onProviderFailure();
  return false;
}

async function createEmailAddressMutation(options: ClerkCredentials, userId: string, emailAddress: string) {
  const response = await clerkApiMutation(options, "email_addresses", "POST", {
    user_id: userId,
    email_address: emailAddress,
    verified: false,
    primary: false,
  });
  if (response === undefined) return { ok: false as const, reason: "unavailable" as const };
  if (isOkStatus(response.status)) {
    const parsed = clerkEmailAddressSchema.safeParse(response.body);
    if (parsed.success) return { ok: true as const, id: parsed.data.id };
  }
  if (isClientRejection(response.status)) return { ok: false as const, reason: "rejected" as const };
  options.onProviderFailure();
  return { ok: false as const, reason: "unavailable" as const };
}

type SentVerification = { id: string; expiresAtMs: number };

/**
 * The verification that each sent code belongs to. Clerk names it only in the reply that sends the code and
 * requires it to check the code. The API is one process (phase 5 decision D-011), so it keeps them in memory. A
 * restart forgets them, and the customer asks for a new code.
 */
function createSentVerifications(clock: () => Date) {
  const sent = new Map<string, SentVerification>();
  return {
    remember(emailAddressId: string, verification: SentVerification) {
      const nowMs = clock().getTime();
      for (const [key, entry] of sent) if (entry.expiresAtMs <= nowMs) sent.delete(key);
      sent.set(emailAddressId, verification);
    },
    find(emailAddressId: string): string | undefined {
      const entry = sent.get(emailAddressId);
      return entry !== undefined && entry.expiresAtMs > clock().getTime() ? entry.id : undefined;
    },
  };
}

type SentVerifications = ReturnType<typeof createSentVerifications>;

async function prepareEmailVerificationMutation(
  options: ClerkCredentials,
  sent: SentVerifications,
  emailAddressId: string,
) {
  const response = await clerkApiMutation(
    options,
    `email_addresses/${encodeURIComponent(emailAddressId)}/prepare_verification`,
    "POST",
  );
  if (response === undefined) return { ok: false as const, reason: "unavailable" as const };
  const verification = isOkStatus(response.status)
    ? clerkSentEmailVerificationSchema.safeParse(response.body)
    : undefined;
  if (verification?.success === true) {
    const { id, expire_at: expiresAtMs } = verification.data;
    sent.remember(emailAddressId, { id, expiresAtMs });
    return { ok: true as const };
  }
  if (isClientRejection(response.status)) return { ok: false as const, reason: "rejected" as const };
  options.onProviderFailure();
  return { ok: false as const, reason: "unavailable" as const };
}

async function attemptEmailVerificationMutation(
  options: ClerkCredentials,
  sent: SentVerifications,
  emailAddressId: string,
  code: string,
) {
  const verificationId = sent.find(emailAddressId);
  if (verificationId === undefined) return "expired" as const;
  const response = await clerkApiMutation(
    options,
    `email_addresses/${encodeURIComponent(emailAddressId)}/attempt_verification`,
    "POST",
    { verification_id: verificationId, code },
  );
  return classifyAttemptResponse(options, response);
}

export function createClerkEmailProviderMethods(options: ClerkCredentials) {
  const sent = createSentVerifications(options.now ?? (() => new Date()));
  return {
    createEmailAddress: (userId: string, emailAddress: string) =>
      createEmailAddressMutation(options, userId, emailAddress),
    prepareEmailVerification: (emailAddressId: string) =>
      prepareEmailVerificationMutation(options, sent, emailAddressId),
    attemptEmailVerification: (emailAddressId: string, code: string) =>
      attemptEmailVerificationMutation(options, sent, emailAddressId, code),
    updateEmailAddress: (emailAddressId: string, params: { primary: boolean }) =>
      mutateEmailBoolean(options, `email_addresses/${encodeURIComponent(emailAddressId)}`, "PATCH", params),
    deleteEmailAddress: (emailAddressId: string) =>
      mutateEmailBoolean(options, `email_addresses/${encodeURIComponent(emailAddressId)}`, "DELETE"),
  };
}

function hasStartEmailMethods(provider: ClerkSessionProvider): provider is ClerkSessionProvider & {
  user: NonNullable<ClerkSessionProvider["user"]>;
  createEmailAddress: NonNullable<ClerkSessionProvider["createEmailAddress"]>;
  prepareEmailVerification: NonNullable<ClerkSessionProvider["prepareEmailVerification"]>;
} {
  return (
    provider.user !== undefined &&
    provider.createEmailAddress !== undefined &&
    provider.prepareEmailVerification !== undefined
  );
}

function hasCompleteEmailMethods(provider: ClerkSessionProvider): provider is ClerkSessionProvider & {
  user: NonNullable<ClerkSessionProvider["user"]>;
  attemptEmailVerification: NonNullable<ClerkSessionProvider["attemptEmailVerification"]>;
  updateEmailAddress: NonNullable<ClerkSessionProvider["updateEmailAddress"]>;
  deleteEmailAddress: NonNullable<ClerkSessionProvider["deleteEmailAddress"]>;
} {
  return (
    provider.user !== undefined &&
    provider.attemptEmailVerification !== undefined &&
    provider.updateEmailAddress !== undefined &&
    provider.deleteEmailAddress !== undefined
  );
}

export async function startEmailChangeFlow(
  provider: ClerkSessionProvider,
  subject: string,
  rawEmail: string,
): Promise<StartEmailChangeResult> {
  if (!hasStartEmailMethods(provider)) return { kind: "unavailable" };
  const parsedUser = clerkUserSchema.safeParse(await provider.user(subject));
  if (!parsedUser.success) return { kind: "unavailable" };
  const normalizedEmail = rawEmail.trim().toLowerCase();
  const existing = parsedUser.data.email_addresses.find(
    (entry) => entry.email_address.toLowerCase() === normalizedEmail,
  );
  // A verified address that is not primary yet comes from a change that stopped halfway, so it may start again.
  if (existing !== undefined && existing.id === parsedUser.data.primary_email_address_id)
    return { kind: "rejected" };
  const created = existing
    ? { ok: true as const, id: existing.id }
    : await provider.createEmailAddress(subject, normalizedEmail);
  if (!created.ok) return { kind: created.reason };
  const prepared = await provider.prepareEmailVerification(created.id);
  return prepared.ok ? { kind: "verification-sent", email: normalizedEmail } : { kind: prepared.reason };
}

/** Removes addresses the change replaced. Every one is tried, and a failure is reported once without identifiers. */
async function removeReplacedEmails(
  deleteEmailAddress: (id: string) => Promise<boolean>,
  replacedIds: readonly string[],
  onEmailCleanupFailure?: () => void,
): Promise<boolean> {
  let removed = true;
  for (const id of replacedIds) if (!(await deleteEmailAddress(id))) removed = false;
  if (!removed) onEmailCleanupFailure?.();
  return removed;
}

/**
 * The verified addresses left over once `primaryId` is already primary. An address that belongs to a linked Google
 * account stays, because removing it would break that sign-in method.
 */
function leftoverEmailIds(user: ClerkUser, primaryId: string): string[] {
  return user.email_addresses
    .filter(
      (entry) =>
        entry.id !== primaryId && entry.verification?.status === "verified" && entry.linked_to.length === 0,
    )
    .map((entry) => entry.id);
}

type EmailChangeStep =
  | { kind: "ready"; replacedIds: readonly string[] }
  | { kind: "incorrect" | "expired" | "unavailable" };

/** Verifies and promotes the new address. A retry after a promotion that already happened only has to clean up. */
async function promoteVerifiedEmail(
  provider: Pick<Required<ClerkSessionProvider>, "attemptEmailVerification" | "updateEmailAddress">,
  user: ClerkUser,
  email: string,
  code: string,
): Promise<EmailChangeStep> {
  const target = user.email_addresses.find((entry) => entry.email_address.toLowerCase() === email);
  if (target === undefined) return { kind: "expired" };
  const oldPrimaryId = user.primary_email_address_id;
  if (target.id === oldPrimaryId) return { kind: "ready", replacedIds: leftoverEmailIds(user, target.id) };
  const verification = await provider.attemptEmailVerification(target.id, code);
  if (verification !== "verified") return { kind: verification };
  if (!(await provider.updateEmailAddress(target.id, { primary: true }))) return { kind: "unavailable" };
  return { kind: "ready", replacedIds: oldPrimaryId ? [oldPrimaryId] : [] };
}

export async function completeEmailChangeFlow(
  provider: ClerkSessionProvider,
  params: {
    subject: string;
    rawEmail: string;
    code: string;
    avatarOrigin: string;
    onEmailCleanupFailure?: (() => void) | undefined;
  },
): Promise<CompleteEmailChangeResult> {
  if (!hasCompleteEmailMethods(provider)) return { kind: "unavailable" };
  const parsedUser = clerkUserSchema.safeParse(await provider.user(params.subject));
  if (!parsedUser.success) return { kind: "unavailable" };
  const email = params.rawEmail.trim().toLowerCase();
  const step = await promoteVerifiedEmail(provider, parsedUser.data, email, params.code.trim());
  if (step.kind !== "ready") return { kind: step.kind };
  if (!(await removeReplacedEmails(provider.deleteEmailAddress, step.replacedIds, params.onEmailCleanupFailure))) {
    return { kind: "unavailable" };
  }
  const profile = toAccountProfile(await provider.user(params.subject), params.avatarOrigin);
  return profile === undefined ? { kind: "unavailable" } : { kind: "updated", profile };
}
