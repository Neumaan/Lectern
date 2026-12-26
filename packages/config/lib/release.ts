import { z } from "zod";
import type { EnvRecord } from "./deployment-settings.ts";

/** Response header through which every deployed surface names the commit it was built from. */
export const releaseIdentityHeader = "x-release-identity";

/** A full, lowercase Git object ID. Branch names, short IDs and the null ID are ambiguous. */
export const releaseIdentitySchema = z.string().regex(/^(?!0+$)(?:[0-9a-f]{40}|[0-9a-f]{64})$/u);

/** The variable Render sets, at build time and run time, to the commit it deployed. */
const renderCommitVariable = "RENDER_GIT_COMMIT";

/**
 * Reads the build revision from `RELEASE_IDENTITY`, or on Render from `RENDER_GIT_COMMIT`. Throws unless it is a
 * full commit SHA. When both are set they must agree, so a value saved on the service cannot outlive a deploy.
 */
export function requireReleaseIdentity(env: EnvRecord): string {
  const supplied = env["RELEASE_IDENTITY"];
  const deployed = env[renderCommitVariable];
  if (supplied !== undefined && deployed !== undefined && supplied !== deployed) {
    throw new Error(`RELEASE_IDENTITY names a different commit than ${renderCommitVariable}.`);
  }
  const parsed = releaseIdentitySchema.safeParse(supplied ?? deployed);
  if (!parsed.success) throw new Error("Invalid RELEASE_IDENTITY. Supply the full commit SHA of the build.");
  return parsed.data;
}

/** Reads the release identity. Staging and production builds must name their revision; local builds may omit it. */
export function parseReleaseIdentity(env: EnvRecord): string | undefined {
  const hosted = env["APP_ENVIRONMENT"] === "staging" || env["APP_ENVIRONMENT"] === "production";
  const supplied = env["RELEASE_IDENTITY"] !== undefined || env[renderCommitVariable] !== undefined;
  return hosted || supplied ? requireReleaseIdentity(env) : undefined;
}
