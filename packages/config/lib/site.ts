import { localStack } from "@acme/local-stack";
import { z } from "zod";
import siteDefaults from "../defaults/site.json" with { type: "json" };
import { APP_ROUTES } from "./routes.ts";

function isAssetUrl(value: string): boolean {
  if (/^\/(?!\/)[A-Za-z0-9._~/-]*$/u.test(value)) return true;
  const url = URL.parse(value);
  return url !== null && url.protocol === "https:" && !url.username && !url.password;
}

/** A root-relative path on the public site or an HTTPS URL. */
export const assetUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .refine(isAssetUrl, "Use a site path or an HTTPS URL.");

const siteBrandingSchema = z.object({ faviconUrl: assetUrlSchema }).strict();
export const brandingOverridesSchema = siteBrandingSchema.partial();

export type SiteBranding = z.infer<typeof siteBrandingSchema>;

export const defaultBranding: SiteBranding = siteBrandingSchema.parse(siteDefaults);

export function mergeBranding(overrides?: { faviconUrl?: string | undefined }): SiteBranding {
  if (!overrides) return defaultBranding;
  return siteBrandingSchema.parse({ ...defaultBranding, ...overrides });
}

const origin = (host: string, port: number) => `http://${host}:${port}`;
const workspaceOrigin = origin(localStack.workspaceHost, localStack.ports.web);

/**
 * Local-profile origins, built from the local stack's hosts and ports. The workspace has its own host so its
 * session cookie stays separate from the site, guest viewer and API.
 */
export const localOrigins = {
  site: origin(localStack.host, localStack.ports.site),
  guest: origin(localStack.guestHost, localStack.ports.site),
  workspace: workspaceOrigin,
  workspaceUrl: `${workspaceOrigin}${APP_ROUTES.workspace}`,
  api: origin(localStack.host, localStack.ports.api),
} as const;
