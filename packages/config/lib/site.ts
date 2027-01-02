import { localStack } from "@acme/local-stack";
import { z } from "zod";
import productDefaults from "../defaults/product.json" with { type: "json" };
import siteDefaults from "../defaults/site.json" with { type: "json" };
import { APP_ROUTES } from "./routes.ts";

export const defaultAppName: string = productDefaults.appName;

function isAssetUrl(value: string): boolean {
  if (/^\/(?!\/)[A-Za-z0-9._~/-]*$/u.test(value)) return true;
  const url = URL.parse(value);
  return url !== null && url.protocol === "https:" && !url.username && !url.password;
}

/** The favicon formats the site build can link (Starlight's `favicon` option). */
const faviconPathPattern = /\.(?:ico|gif|jpe?g|png|svg)$/iu;

function hasFaviconFormat(value: string): boolean {
  // The query and hash do not name the file, so only the path decides its format.
  const url = URL.parse(value, "https://site.invalid");
  return url !== null && faviconPathPattern.test(url.pathname);
}

/** A root-relative path on the public site or an HTTPS URL, naming an .ico, .gif, .jpg, .png or .svg file. */
export const faviconUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(2048)
  .refine(isAssetUrl, "Use a site path or an HTTPS URL.")
  .refine(hasFaviconFormat, "Use an .ico, .gif, .jpg, .jpeg, .png or .svg file.");

const siteBrandingSchema = z.object({ faviconUrl: faviconUrlSchema }).strict();
export const brandingOverridesSchema = siteBrandingSchema.partial();

export type SiteBranding = z.infer<typeof siteBrandingSchema>;

export const defaultBranding: SiteBranding = siteBrandingSchema.parse(siteDefaults, { jitless: true });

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
  site: origin(localStack.siteHost, localStack.ports.site),
  guest: origin(localStack.guestHost, localStack.ports.site),
  workspace: workspaceOrigin,
  workspaceUrl: `${workspaceOrigin}${APP_ROUTES.workspace}`,
  api: origin(localStack.host, localStack.ports.api),
} as const;
