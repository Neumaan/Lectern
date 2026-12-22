// @vitest-environment jsdom
import { WORKSPACE_SETTINGS_ERROR_MESSAGE, WORKSPACE_SETTINGS_FALLBACK_MESSAGE } from "@acme/api-contract";
import { screen, waitFor } from "@testing-library/dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest";
import { createFetchHarness } from "../../../tests/fakes/fetch-harness.ts";
import type { WorkspacePage as WorkspacePageComponent } from "./workspace-page.tsx";

const fetchHarness = createFetchHarness();
let WorkspacePage: typeof WorkspacePageComponent;

beforeAll(async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  // The oRPC link captures globalThis.fetch when the module constructs its client.
  fetchHarness.install();
  ({ WorkspacePage } = await import("./workspace-page.tsx"));
}, 30_000);

afterEach(() => {
  cleanup();
  fetchHarness.reset();
});

afterAll(() => {
  fetchHarness.restore();
  vi.unstubAllGlobals();
});

function jsonResponse(payload: unknown, status: number) {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

function renderWorkspacePage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <WorkspacePage />
    </QueryClientProvider>,
  );
}

test("shows approved error with request reference and recovers on Retry", async () => {
  fetchHarness.respondWith(() =>
    fetchHarness.callCount === 1
      ? jsonResponse(
          {
            json: {
              defined: true,
              code: "INTERNAL_SERVER_ERROR",
              status: 500,
              message: "Untrusted server detail",
              data: { code: "INTERNAL_ERROR", message: "Untrusted server detail", requestId: "req-retry-1" },
            },
          },
          500,
        )
      : jsonResponse({ json: { appName: "Lectern", artifactTypes: [{ key: "slides", label: "Slides" }] } }, 200),
  );
  renderWorkspacePage();
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(WORKSPACE_SETTINGS_ERROR_MESSAGE));
  expect(screen.getByRole("alert").textContent).toContain("Reference: req-retry-1");
  expect(screen.getByRole("alert").textContent).not.toContain("Untrusted server detail");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() =>
    expect(screen.getByRole("list", { name: "Available artifact types" }).textContent).toContain("Slides"),
  );
  expect(fetchHarness.callCount).toBe(2);
});

test("uses fallback copy when response cannot be parsed", async () => {
  fetchHarness.respondWith(() => new Response("raw proxy crash", { status: 502 }));
  renderWorkspacePage();
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toContain(WORKSPACE_SETTINGS_FALLBACK_MESSAGE),
  );
  expect(screen.getByRole("alert").textContent).not.toContain("raw proxy crash");
  expect(screen.queryByText(/Reference:/)).toBeNull();
});

test("renders a custom app name and artifact entries with exact copy", async () => {
  fetchHarness.respondWith(() =>
    jsonResponse(
      {
        json: {
          appName: "CustomApp",
          artifactTypes: [
            { key: "slides", label: "Slides" },
            { key: "decks", label: "Decks" },
          ],
        },
      },
      200,
    ),
  );
  renderWorkspacePage();
  const list = await screen.findByRole("list", { name: "Available artifact types" });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Workspace");
  const navigation = screen.getByRole("navigation", { name: "CustomApp" });
  expect(navigation.getAttribute("aria-label")).toBe("CustomApp");
  expect(screen.getByRole("link", { name: "CustomApp" }).textContent).toBe("CustomApp");
  expect(document.title).toBe("Workspace | CustomApp");
  const items = [...list.querySelectorAll("li")].map((item) => item.textContent);
  expect(items).toEqual(["Slides (slides)", "Decks (decks)"]);
});

test("falls back to the default app name when settings omit it", async () => {
  fetchHarness.respondWith(() =>
    jsonResponse({ json: { artifactTypes: [{ key: "decks", label: "Decks" }] } }, 200),
  );
  renderWorkspacePage();
  const list = await screen.findByRole("list", { name: "Available artifact types" });
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Workspace");
  expect(screen.getByRole("link", { name: "Lectern" }).textContent).toBe("Lectern");
  expect(document.title).toBe("Workspace | Lectern");
  expect([...list.querySelectorAll("li")].map((item) => item.textContent)).toEqual(["Decks (decks)"]);
});
