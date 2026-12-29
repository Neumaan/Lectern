import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ReverifySecondFactor } from "../staff-console-actions.tsx";
import type { StaffConsolePage as StaffConsolePageComponent } from "../staff-console-page.tsx";
import { routePath, setupPageHarness } from "./page-helpers.ts";

export type ConsoleHandler = (path: string, method: string, body: unknown) => Response | Promise<Response>;
type RenderOptions = {
  actions?: ReactNode;
  onReverify?: ReverifySecondFactor;
  createIdempotencyKey?: () => string;
};

export function setupStaffConsoleHarness() {
  return setupPageHarness(async () => (await import("../staff-console-page.tsx")).StaffConsolePage);
}

function buildConsoleRouter(Page: typeof StaffConsolePageComponent, options: RenderOptions) {
  const rootRoute = createRootRoute();
  const adminRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/admin/config",
    component: () => (
      <Page
        {...(options.actions === undefined ? {} : { actions: options.actions })}
        {...(options.onReverify === undefined ? {} : { onReverify: options.onReverify })}
        {...(options.createIdempotencyKey === undefined
          ? {}
          : { createIdempotencyKey: options.createIdempotencyKey })}
      />
    ),
  });
  const appRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/app",
    component: () => <main data-testid="workspace-destination" />,
  });
  return createRouter({
    routeTree: rootRoute.addChildren([adminRoute, appRoute]),
    history: createMemoryHistory({ initialEntries: ["/admin/config"] }),
  });
}

export async function renderStaffConsole(
  harness: ReturnType<typeof setupStaffConsoleHarness>,
  handler: ConsoleHandler,
  options: RenderOptions = {},
) {
  const { page: Page, client } = harness.state;
  harness.respondWith(async (request) => {
    const text = request.method === "POST" ? await request.text() : "";
    return handler(routePath(request.url), request.method, text.length > 0 ? JSON.parse(text) : undefined);
  });
  const router = buildConsoleRouter(Page, options);
  render(
    <QueryClientProvider client={client.queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await router.load();
}
