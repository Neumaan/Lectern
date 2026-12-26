import { z } from "zod";

const keyPattern = /^pk_(test|live)_(.+)$/u;
const base64Schema = z.base64();

export type ClerkPublishableKey = { readonly instance: "test" | "live"; readonly frontendApi: string };

/**
 * Reads a Clerk publishable key: `pk_test_` or `pk_live_`, then the base64 of the Frontend API host and `$`.
 * Returns undefined for anything else, so callers can refuse the key without echoing it.
 */
export function decodeClerkPublishableKey(key: string): ClerkPublishableKey | undefined {
  const match = keyPattern.exec(key);
  const [, instance, payload] = match ?? [];
  if ((instance !== "test" && instance !== "live") || payload === undefined) return undefined;
  if (!base64Schema.safeParse(payload).success) return undefined;
  const decoded = atob(payload);
  if (!decoded.endsWith("$") || decoded.length === 1) return undefined;
  return { instance, frontendApi: decoded.slice(0, -1) };
}
