import { createRootRoute, createRoute, createRouter, Link, RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { WorkspaceScreen } from "./workspace-screen.tsx";
import "./styles.css";

const rootRoute = createRootRoute({ notFoundComponent: PageNotFound });
const workspaceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/app",
  errorComponent: WorkspaceUnavailable,
}).lazy(() => import("./workspace-page.tsx").then((route) => route.workspacePage));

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
      <button
        className="mt-4 rounded-md bg-workspace-accent px-4 py-2 font-medium text-white"
        onClick={reload}
        type="button"
      >
        Reload workspace
      </button>
    </WorkspaceScreen>
  );
}

function PageNotFound() {
  return (
    <WorkspaceScreen heading="Page not found">
      <p>This address does not match a workspace page.</p>
      <Link className="mt-4 inline-block rounded-sm font-medium text-workspace-accent underline" to="/app">
        Back to workspace
      </Link>
    </WorkspaceScreen>
  );
}

function mount(container: HTMLElement | null) {
  if (!container) throw new Error("Workspace root element is missing.");
  createRoot(container).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}

mount(document.getElementById("root"));
