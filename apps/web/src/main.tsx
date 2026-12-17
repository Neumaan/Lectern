import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  RouterProvider,
} from "@tanstack/react-router";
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

const router = createRouter({ routeTree: rootRoute.addChildren([workspaceRoute]) });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

function WorkspaceUnavailable() {
  return (
    <WorkspaceScreen heading="Workspace unavailable">
      <p>Reload the workspace to try again.</p>
      <button
        className="mt-4 rounded-md bg-workspace-accent px-4 py-2 font-medium text-white"
        onClick={() => window.location.reload()}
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
      <Link
        className="mt-4 inline-block rounded-sm font-medium text-workspace-accent underline"
        to="/app"
      >
        Back to workspace
      </Link>
    </WorkspaceScreen>
  );
}

const container = document.getElementById("root");
if (!container) throw new Error("Workspace root element is missing.");

createRoot(container).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
