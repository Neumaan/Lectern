import { ADMIN_CONFIG_PATH, ADMIN_PATH, APP_ROUTES } from "@acme/config";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Link,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { applyThemePreference, parseThemeCookie } from "./theme-preference.ts";
import { createWorkspaceAccountClient, preferencesQueryKey, workspaceClient } from "./workspace-client.ts";
import { WorkspacePalette } from "./workspace-palette.tsx";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";
import "./styles.css";

const rootRoute = createRootRoute({ notFoundComponent: PageNotFound });
const workspaceErrorComponent = lazyRouteComponent(
  () => import("./workspace-recovery.tsx"),
  "WorkspaceUnavailable",
);
const workspaceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: APP_ROUTES.workspace,
  errorComponent: workspaceErrorComponent,
}).lazy(async () => (await import("./workspace-page.tsx")).workspacePage);
const preferencesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: APP_ROUTES.preferences,
  errorComponent: workspaceErrorComponent,
}).lazy(async () => (await import("./preferences-page.tsx")).preferencesPage);
const creationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: APP_ROUTES.create,
  errorComponent: workspaceErrorComponent,
}).lazy(async () => (await import("./creation-page.tsx")).creationPage);
const profileRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: APP_ROUTES.profile,
  errorComponent: workspaceErrorComponent,
}).lazy(async () => (await import("./profile-page.tsx")).profilePage);
const securityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: APP_ROUTES.security,
  errorComponent: workspaceErrorComponent,
}).lazy(async () => (await import("./security-page.tsx")).securityPage);
const billingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: APP_ROUTES.billing,
  errorComponent: workspaceErrorComponent,
}).lazy(async () => (await import("./billing-page.tsx")).billingPage);
const billingCreditsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: APP_ROUTES.billingCredits,
  errorComponent: workspaceErrorComponent,
}).lazy(async () => (await import("./billing-credits-page.tsx")).billingCreditsPage);
const billingInvoicesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: APP_ROUTES.billingInvoices,
  errorComponent: workspaceErrorComponent,
}).lazy(async () => (await import("./billing-invoices-page.tsx")).billingInvoicesPage);
const billingCheckoutReturnRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: APP_ROUTES.billingCheckoutReturn,
  errorComponent: workspaceErrorComponent,
}).lazy(async () => (await import("./billing-checkout-return.tsx")).billingCheckoutReturnPage);
const staffAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: ADMIN_PATH,
  errorComponent: workspaceErrorComponent,
}).lazy(async () => (await import("./staff-console-page.tsx")).staffAdminPage);
const staffConfigRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: ADMIN_CONFIG_PATH,
  errorComponent: workspaceErrorComponent,
}).lazy(async () => (await import("./staff-console-page.tsx")).staffConfigPage);

export const router = createRouter({
  routeTree: rootRoute.addChildren([
    workspaceRoute,
    creationRoute,
    preferencesRoute,
    profileRoute,
    securityRoute,
    billingRoute,
    billingCreditsRoute,
    billingInvoicesRoute,
    billingCheckoutReturnRoute,
    staffAdminRoute,
    staffConfigRoute,
  ]),
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

function PageNotFound() {
  const { content, screen } = useRuntimeShell();
  const { copy } = content;
  return (
    <WorkspaceScreen {...screen} heading={copy.notFoundHeading}>
      <p>{copy.notFoundBody}</p>
      <Link className="mt-4 inline-block rounded-sm font-medium text-link underline" to={APP_ROUTES.workspace}>
        {copy.backToWorkspaceLabel}
      </Link>
    </WorkspaceScreen>
  );
}

function WorkspaceThemeSync() {
  const shouldSync =
    parseThemeCookie(document.cookie) === undefined &&
    (window.location.pathname === APP_ROUTES.workspace ||
      window.location.pathname.startsWith(`${APP_ROUTES.workspace}/`));
  const preferences = useQuery({
    queryKey: preferencesQueryKey,
    enabled: shouldSync && window.location.pathname !== APP_ROUTES.preferences,
    queryFn: () => createWorkspaceAccountClient().account.preferences.get({}),
  });
  useEffect(() => {
    if (preferences.data) applyThemePreference(preferences.data.theme);
  }, [preferences.data]);
  return null;
}

function mount(container: HTMLElement | null) {
  if (!container) throw new Error("Workspace root element is missing.");
  const root = createRoot(container);
  root.render(
    <StrictMode>
      <QueryClientProvider client={workspaceClient.queryClient}>
        <WorkspacePalette />
        <WorkspaceThemeSync />
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
  return root;
}

/** The page's React root. Whoever replaces the page, such as a test, unmounts it so no query keeps reporting. */
export const workspaceRoot = mount(document.getElementById("root"));
