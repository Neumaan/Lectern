/// <reference lib="dom" />

import { z } from "zod";
import { clerkUserSchema } from "./clerk-api.ts";
import type { AccountProfile, LinkedMethod } from "./workspace-session.ts";

const firstFactorClaimsSchema = z.object({
  iat: z.int().positive(),
  fva: z.tuple([z.int().nonnegative(), z.int().min(-1)]),
});
const secondFactorClaimsSchema = z.object({
  iat: z.int().positive(),
  fva: z.tuple([z.int().min(-1), z.int().nonnegative()]),
});

function googleAvatarUrl(raw: string | null | undefined, avatarOrigin: string): string | null {
  if (!raw) return null;
  const parsed = URL.parse(raw);
  return parsed && parsed.protocol === "https:" && parsed.origin === avatarOrigin ? parsed.href : null;
}

type ClerkUser = z.infer<typeof clerkUserSchema>;

function isVerifiedGoogleAccount(entry: ClerkUser["external_accounts"][number]): boolean {
  return (
    (entry.provider === "oauth_google" || entry.provider === "google") && entry.verification?.status === "verified"
  );
}

function formatGoogleName(
  account: ClerkUser["external_accounts"][number] | undefined,
  avatarOrigin: string,
): {
  googleName: string | null;
  avatarUrl: string | null;
} {
  const parts = [account?.first_name?.trim(), account?.last_name?.trim()].filter((part): part is string =>
    Boolean(part),
  );
  return {
    googleName: parts.length > 0 ? parts.join(" ") : null,
    avatarUrl:
      googleAvatarUrl(account?.avatar_url, avatarOrigin) ?? googleAvatarUrl(account?.image_url, avatarOrigin),
  };
}

export function toAccountProfile(raw: unknown, avatarOrigin: string): AccountProfile | undefined {
  const parsed = clerkUserSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const user = parsed.data;
  const primaryEmail = user.email_addresses.find(
    (entry) => entry.id === user.primary_email_address_id && entry.verification?.status === "verified",
  );
  const googleAccount = user.external_accounts.find(isVerifiedGoogleAccount);
  const linkedMethods: LinkedMethod[] = [
    ...(primaryEmail === undefined ? [] : (["email"] as const)),
    ...(googleAccount === undefined ? [] : (["google"] as const)),
  ];
  return {
    email: primaryEmail?.email_address ?? null,
    linkedMethods,
    ...formatGoogleName(googleAccount, avatarOrigin),
  };
}

export function readFactorAge(claims: unknown, now: Date, index: 0 | 1): number | undefined {
  const schema = index === 0 ? firstFactorClaimsSchema : secondFactorClaimsSchema;
  const parsed = schema.safeParse(claims);
  if (!parsed.success) return undefined;
  // Clerk reports factor ages in minutes at issuance. A replayed token must still age.
  const elapsedSeconds = now.getTime() / 1_000 - parsed.data.iat;
  return elapsedSeconds >= 0 ? parsed.data.fva[index] * 60 + elapsedSeconds : undefined;
}
