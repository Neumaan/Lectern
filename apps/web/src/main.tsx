import {
  APP_ROUTES,
  applyAuthorshipTheme,
  defaultFeatures,
  defaultLocalization,
  defaultProductSettings,
  defaultPublicContent,
  publicThemeSchema,
} from "@acme/config";
import { Button } from "@acme/ui";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Link, RouterProvider } from "@tanstack/react-router";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { workspaceClient } from "./workspace-client.ts";
import { WorkspaceScreen } from "./workspace-screen.tsx";
import "./styles.css";

const rootRoute = createRootRoute({ notFoundComponent: PageNotFound });
const workspaceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: APP_ROUTES.workspace,
  errorComponent: WorkspaceUnavailable,
}).lazy(async () => (await import("./workspace-page.tsx")).workspacePage);

export const router = createRouter({ routeTree: rootRoute.addChildren([workspaceRoute]) });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

export function reloadPage() {
  window.location.reload();
}

function useRuntimeShell() {
  const settings = useQuery(workspaceClient.orpc.workspace.bootstrap.queryOptions(), workspaceClient.queryClient);
  const content = useQuery(workspaceClient.orpc.workspace.content.queryOptions(), workspaceClient.queryClient);
  const features = useQuery(workspaceClient.orpc.workspace.features.queryOptions(), workspaceClient.queryClient);
  const localization = useQuery(
    workspaceClient.orpc.workspace.localization.queryOptions(),
    workspaceClient.queryClient,
  );
  return {
    appName: settings.data?.appName ?? defaultProductSettings.appName,
    copy: content.data?.copy ?? defaultPublicContent.copy,
    navigation: content.data?.navigation ?? defaultPublicContent.navigation,
    features: features.data ?? defaultFeatures,
    localization: localization.data ?? defaultLocalization,
  };
}

export function WorkspaceUnavailable({ reload = reloadPage }: { reload?: () => void } = {}) {
  const { appName, copy, navigation, features, localization } = useRuntimeShell();
  return (
    <WorkspaceScreen
      appName={appName}
      features={features}
      heading={copy.unavailableHeading}
      localization={localization}
      navigation={navigation}
    >
      <p>{copy.unavailableBody}</p>
      <Button className="mt-4" onClick={reload} type="button">
        {copy.reloadLabel}
      </Button>
    </WorkspaceScreen>
  );
}

function PageNotFound() {
  const { appName, copy, navigation, features, localization } = useRuntimeShell();
  return (
    <WorkspaceScreen
      appName={appName}
      features={features}
      heading={copy.notFoundHeading}
      localization={localization}
      navigation={navigation}
    >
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
    const settings = publicThemeSchema.safeParse(palette.data);
    if (settings.success && settings.data.theme) {
      applyAuthorshipTheme(settings.data.theme, document.documentElement.style);
    }
  }, [palette.data]);
  return null;
}

function mount(container: HTMLElement | null) {
  if (!container) throw new Error("Workspace root element is missing.");
  createRoot(container).render(
    <StrictMode>
      <QueryClientProvider client={workspaceClient.queryClient}>
        <WorkspacePalette />
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
}

mount(document.getElementById("root"));
