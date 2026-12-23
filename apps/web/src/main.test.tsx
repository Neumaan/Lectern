// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

beforeEach(() => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.resetModules();
});

test("refuses to mount without the workspace root element", async () => {
  document.body.innerHTML = "";
  await expect(import("./main.tsx")).rejects.toThrow("Workspace root element is missing.");
}, 30_000);

test("renders the not-found page, opens the lazy workspace page, and offers a reload fallback", async () => {
  const container = document.createElement("div");
  container.id = "root";
  document.body.append(container);
  const { router, WorkspaceUnavailable } = await import("./main.tsx");
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Page not found"));
  expect(screen.getByText("This address does not match a workspace page.").tagName).toBe("P");
  const link = screen.getByRole("link", { name: "Back to workspace" });
  expect(link.getAttribute("href")).toBe("/app");
  const { workspacePage } = await import("./workspace-page.tsx");
  fireEvent.click(link);
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Workspace"), {
    timeout: 5_000,
  });
  expect(screen.getByText("Visit the Help center for documentation.").tagName).toBe("P");
  expect(router.state.location.pathname).toBe("/app");
  expect(document.title).toBe("Workspace | Lectern");
  expect(workspacePage.options.id).toBe("/app");

  cleanup();
  document.body.innerHTML = "";
  const reload = vi.fn();
  render(<WorkspaceUnavailable reload={reload} />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Workspace unavailable");
  expect(screen.getByText("Reload the workspace to try again.").tagName).toBe("P");
  expect(document.title).toBe("Workspace unavailable | Lectern");
  fireEvent.click(screen.getByRole("button", { name: "Reload workspace" }));
  expect(reload).toHaveBeenCalledTimes(1);
}, 30_000);

test("reloads the page through the browser location by default", async () => {
  window.history.replaceState(null, "", "/");
  const container = document.createElement("div");
  container.id = "root";
  document.body.append(container);
  const { reloadPage, WorkspaceUnavailable } = await import("./main.tsx");
  await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Page not found"));
  cleanup();
  render(<WorkspaceUnavailable />);
  expect(screen.getByRole("button", { name: "Reload workspace" }).getAttribute("type")).toBe("button");
  const reload = vi.fn();
  vi.stubGlobal("window", { location: { reload } });
  try {
    reloadPage();
    expect(reload).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
