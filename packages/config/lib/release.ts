import { z } from "zod";
import type { EnvRecord } from "./deployment-settings.ts";

/** Response header through which every deployed surface names the commit it was built from. */
export const releaseIdentityHeader = "x-release-identity";

/** A full, lowercase Git object ID. Branch names, short IDs and the null ID are ambiguous. */
export const releaseIdentitySchema = z.string().regex(/^(?!0+$)(?:[0-9a-f]{40}|[0-9a-f]{64})$/u);

/** Reads `RELEASE_IDENTITY`. Staging and production builds must name their revision; local builds may omit it. */
export function parseReleaseIdentity(env: EnvRecord): string | undefined {
  const raw = env["RELEASE_IDENTITY"];
  const hosted = env["APP_ENVIRONMENT"] === "staging" || env["APP_ENVIRONMENT"] === "production";
  if (raw === undefined && !hosted) return undefined;
  const parsed = releaseIdentitySchema.safeParse(raw);
  if (!parsed.success) throw new Error("Invalid RELEASE_IDENTITY. Supply the full commit SHA of the build.");
  return parsed.data;
}
