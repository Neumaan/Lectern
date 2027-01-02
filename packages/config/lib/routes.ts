import { z } from "zod";

export const APP_ROUTES = {
  home: "/",
  help: "/help",
  workspace: "/app",
  create: "/app/create",
  billing: "/app/billing",
  billingCredits: "/app/billing/credits",
  billingInvoices: "/app/billing/invoices",
  billingCheckoutReturn: "/app/billing/checkout/return",
  preferences: "/app/settings/preferences",
  profile: "/app/settings/profile",
  security: "/app/settings/security",
  signIn: "/sign-in",
  signUp: "/sign-up",
} as const;

/** Sign-in that returns to the billing page. The marker is fixed, so no address in a link is ever followed. */
export const BILLING_SIGN_IN_PATH = `${APP_ROUTES.signIn}#billing`;
export const GOOGLE_SIGN_IN_CALLBACK_PATH = "/sign-in/google";
/** The workspace server route that turns a verified sign-in into a workspace session cookie. */
export const SIGN_IN_SESSION_PATH = "/sign-in/session";
export const SESSION_STATUS_PATH = `${SIGN_IN_SESSION_PATH}/status`;
export const CHOOSE_ONBOARDING_PATH = "/onboarding/choose";
export const REMEMBERED_CHOICES_PATH = "/onboarding/choices";
export const sessionStatusSchema = z.boolean();
/** Updates the verified second factor of an existing staff workspace session. */
export const SIGN_IN_SESSION_REVERIFY_PATH = `${SIGN_IN_SESSION_PATH}/reverify`;
/** The workspace server route that revokes the current session and clears its host cookie. */
export const SIGN_OUT_PATH = "/sign-out";
/** The workspace server route that revokes every session of the current user and clears the host cookie. */
export const SIGN_OUT_EVERYWHERE_PATH = "/sign-out/everywhere";
/** The workspace host routes for the staff configuration console. */
export const ADMIN_PATH = "/admin";
export const ADMIN_CONFIG_PATH = "/admin/config";
/** The internal configuration prefix and the paths under it, forwarded by the workspace host. */
export const CONFIG_INTERNAL_PREFIX = "/internal/config";
export const CONFIG_HISTORY_PATH = `${CONFIG_INTERNAL_PREFIX}/history`;
/** A staff page asks for billing details with this type. An older page does not, and its schemas refuse new fields. */
export const CONFIG_BILLING_ACCEPT = "application/json; profile=billing";
export const LABELS_MEDIA_TYPE = "application/json; profile=labels";
export const MARKETING_MEDIA_TYPE = "application/json; profile=marketing";
export const ONBOARDING_MEDIA_TYPE = "application/json; profile=onboarding";
export const CONFIG_REVIEW_PATH = `${CONFIG_INTERNAL_PREFIX}/review`;
export const CONFIG_PUBLISH_PATH = `${CONFIG_INTERNAL_PREFIX}/publish`;
export const CONFIG_ROLLBACK_PATH = `${CONFIG_INTERNAL_PREFIX}/rollback`;
export const CONFIG_REPAIR_PATH = `${CONFIG_INTERNAL_PREFIX}/repair-delivery`;
/** The staff-only database readiness probe path forwarded by the workspace host. */
export const READINESS_PATH = "/readyz";

export type PublicSiteRoute = typeof APP_ROUTES.home | typeof APP_ROUTES.help;

export const publicSiteRouteSchema = z.enum([APP_ROUTES.home, APP_ROUTES.help]);

export const PUBLIC_SITE_ROUTE_METADATA: Readonly<
  Record<
    PublicSiteRoute,
    { readonly titleKey: "homeTitle" | "helpTitle"; readonly descKey: "homeDescription" | "helpDescription" }
  >
> = {
  [APP_ROUTES.home]: { titleKey: "homeTitle", descKey: "homeDescription" },
  [APP_ROUTES.help]: { titleKey: "helpTitle", descKey: "helpDescription" },
};

export function publicSiteHref(siteOrigin: string, currentOrigin: string, route: PublicSiteRoute): string {
  const base = siteOrigin === currentOrigin ? "" : siteOrigin.replace(/\/$/u, "");
  return `${base}${route}`;
}
