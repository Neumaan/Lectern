import { z } from "zod";

export const APP_ROUTES = {
  home: "/",
  help: "/help",
  workspace: "/app",
  preferences: "/app/settings/preferences",
  signIn: "/sign-in",
  signUp: "/sign-up",
} as const;

export const GOOGLE_SIGN_IN_CALLBACK_PATH = "/sign-in/google";
/** The workspace server route that turns a verified sign-in into a workspace session cookie. */
export const SIGN_IN_SESSION_PATH = "/sign-in/session";
/** The workspace server route that revokes the current session and clears its host cookie. */
export const SIGN_OUT_PATH = "/sign-out";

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
