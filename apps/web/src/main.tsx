import { ADMIN_CONFIG_PATH, ADMIN_PATH, APP_ROUTES, applyAuthorshipTheme, publicThemeSchema } from "@acme/config";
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
import { workspaceClient } from "./workspace-client.ts";
import { useRuntimeShell, WorkspaceScreen } from "./workspace-screen.tsx";
import "./styles.css";

const rootRoute = createRootRoute({ notFoundComponent: PageNotFound });
const workspaceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: APP_ROUTES.workspace,
  errorComponent: lazyRouteComponent(() => import("./workspace-recovery.tsx"), "WorkspaceUnavailable"),
}).lazy(async () => (await import("./workspace-page.tsx")).workspacePage);
const staffAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: ADMIN_PATH,
  errorComponent: lazyRouteComponent(() => import("./workspace-recovery.tsx"), "WorkspaceUnavailable"),
}).lazy(async () => (await import("./staff-console-page.tsx")).staffAdminPage);
const staffConfigRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: ADMIN_CONFIG_PATH,
  errorComponent: lazyRouteComponent(() => import("./workspace-recovery.tsx"), "WorkspaceUnavailable"),
}).lazy(async () => (await import("./staff-console-page.tsx")).staffConfigPage);

export const router = createRouter({
  routeTree: rootRoute.addChildren([workspaceRoute, staffAdminRoute, staffConfigRoute]),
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

function WorkspacePalette() {
  const palette = useQuery(workspaceClient.orpc.workspace.theme.queryOptions());
  useEffect(() => {
    const settings = publicThemeSchema.safeParse(palette.data, { jitless: true });
    if (settings.success && settings.data.theme) {
      applyAuthorshipTheme(settings.data.theme, document.documentElement.style);
    }
  }, [palette.data]);
  return null;
}

function mount(container: HTMLElement | null) {
  if (!container) throw new Error("Workspace root element is missing.");
  const root = createRoot(container);
  root.render(
    <StrictMode>
      <QueryClientProvider client={workspaceClient.queryClient}>
        <WorkspacePalette />
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
  return root;
}

/** The page's React root. Whoever replaces the page, such as a test, unmounts it so no query keeps reporting. */
export const workspaceRoot = mount(document.getElementById("root"));
