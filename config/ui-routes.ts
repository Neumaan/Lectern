import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import {
  ADMIN_CONFIG_PATH,
  ADMIN_PATH,
  APP_ROUTES,
  defaultCreationCopy,
  defaultPublicContent,
  localOrigins,
  publicSiteRouteSchema,
} from "@acme/config";

export const publicInjectedRoutes = ["/", "/pricing", "/features", "/contact"] as const;

export const uiRoutes = [
  {
    id: "home",
    app: "site",
    path: "/",
    heading: "Write one paragraph. Leave with the deck.",
    title: "Home",
    javascriptKiB: 100,
  },
  { id: "pricing", app: "site", path: "/pricing", heading: "Pricing", javascriptKiB: 100 },
  { id: "features", app: "site", path: "/features", heading: "Features", javascriptKiB: 100 },
  { id: "contact", app: "site", path: "/contact", heading: "Contact support", javascriptKiB: 100 },
  { id: "help", app: "site", path: "/help", heading: "Help", javascriptKiB: 100 },
  { id: "help-plans", app: "site", path: "/help/plans", heading: "Plans", javascriptKiB: 100 },
  { id: "help-credits", app: "site", path: "/help/credits", heading: "Credits", javascriptKiB: 100 },
  { id: "help-payments", app: "site", path: "/help/payments", heading: "Payments", javascriptKiB: 100 },
  { id: "help-cancelling", app: "site", path: "/help/cancelling", heading: "Cancelling", javascriptKiB: 100 },
  { id: "workspace", app: "web", path: "/app", heading: "Workspace", javascriptKiB: 250 },
  {
    id: "help-sign-in",
    app: "site",
    path: "/help/sign-in",
    heading: "Signing in and account access",
    javascriptKiB: 100,
  },
] as const;

export type AccountPage = { path: string; visitor: "guest" | "customer" | "staff"; heading: string };

const { copy, signIn } = defaultPublicContent;

/** Workspace pages outside `uiRoutes`: `tests/e2e/accessibility.e2e.ts` audits them as the visitor who sees them. */
export const accountPages: readonly AccountPage[] = [
  { path: APP_ROUTES.signIn, visitor: "guest", heading: signIn.heading },
  { path: APP_ROUTES.signUp, visitor: "guest", heading: signIn.signUpHeading },
  { path: APP_ROUTES.preferences, visitor: "customer", heading: copy.preferencesHeading },
  { path: APP_ROUTES.profile, visitor: "customer", heading: copy.profileHeading },
  { path: APP_ROUTES.security, visitor: "customer", heading: copy.securityHeading },
  { path: APP_ROUTES.billing, visitor: "customer", heading: copy.billingHeading },
  { path: APP_ROUTES.billingCheckoutReturn, visitor: "customer", heading: copy.billingCheckoutReturnHeading },
  { path: APP_ROUTES.billingCredits, visitor: "customer", heading: copy.billingCreditsHeading },
  { path: APP_ROUTES.billingInvoices, visitor: "customer", heading: copy.billingInvoicesHeading },
  { path: APP_ROUTES.create, visitor: "customer", heading: defaultCreationCopy.heading },
  { path: ADMIN_PATH, visitor: "staff", heading: copy.staffConsoleHeading },
  { path: ADMIN_CONFIG_PATH, visitor: "staff", heading: copy.staffConsoleHeading },
];

export function appOrigin(app: UiRoute["app"]) {
  return app === "web" ? localOrigins.workspace : localOrigins[app];
}

export function publishedRoutes(contentRoot = new URL("../apps/site/src/content/docs/", import.meta.url)) {
  return readdirSync(contentRoot, { encoding: "utf8", recursive: true })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => /\.mdx?$/u.test(file) && !file.split("/").some((segment) => segment.startsWith("_")))
    .map((file) => `/${file.replace(/(?:^|\/)index\.mdx?$|\.mdx?$/u, "")}`)
    .sort();
}

export type UiRoute = {
  id: string;
  app: "web" | "site" | "api";
  path: string;
  heading: string;
  title?: string;
  javascriptKiB: number;
};

export function validateUiRoutes(routes: readonly UiRoute[]) {
  const published = [...new Set([...publishedRoutes(), ...publicInjectedRoutes])].sort();
  const audited = routes
    .filter(({ app }) => app === "site")
    .map(({ path }) => path)
    .sort();
  assert.deepEqual(audited, published, "Every public content route must appear in the UI audit.");
  assert.deepEqual(
    routes.filter(({ app }) => app === "web").map(({ path }) => path),
    [APP_ROUTES.workspace],
    "The workspace entry route must appear in the UI audit.",
  );
}

/** Every page the workspace host serves: the shared routes that the public site does not own, and the staff console. */
export function workspacePages(routes: Readonly<Record<string, string>> = APP_ROUTES) {
  const shared = Object.values(routes).filter((path) => !publicSiteRouteSchema.safeParse(path).success);
  return [...shared, ADMIN_PATH, ADMIN_CONFIG_PATH].sort();
}

export function validateAccountPages(pages: readonly AccountPage[], expected = workspacePages()) {
  const audited = [...uiRoutes.filter(({ app }) => app === "web"), ...pages].map(({ path }) => path).sort();
  assert.deepEqual(audited, expected, "Every workspace page must appear in the accessibility audit.");
}

if (import.meta.main) {
  validateUiRoutes(uiRoutes);
  validateAccountPages(accountPages);
}
