import { Button } from "@acme/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Link, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { workspaceClient } from "./workspace-client.ts";
import { WorkspaceScreen } from "./workspace-screen.tsx";
import "./styles.css";

const rootRoute = createRootRoute({ notFoundComponent: PageNotFound });
const workspaceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/app",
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

export function WorkspaceUnavailable({ reload = reloadPage }: { reload?: () => void } = {}) {
  return (
    <WorkspaceScreen heading="Workspace unavailable">
      <p>Reload the workspace to try again.</p>
      <Button className="mt-4" onClick={reload} type="button">
        Reload workspace
      </Button>
    </WorkspaceScreen>
  );
}

function PageNotFound() {
  return (
    <WorkspaceScreen heading="Page not found">
      <p>This address does not match a workspace page.</p>
      <Link className="mt-4 inline-block rounded-sm font-medium text-link underline" to="/app">
        Back to workspace
      </Link>
    </WorkspaceScreen>
  );
}

function mount(container: HTMLElement | null) {
  if (!container) throw new Error("Workspace root element is missing.");
  createRoot(container).render(
    <StrictMode>
      <QueryClientProvider client={workspaceClient.queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
}

mount(document.getElementById("root"));
