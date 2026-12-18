// @vitest-environment jsdom
import { screen } from "@testing-library/dom";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("renders workspace navigation and reflects the current screen in the title", async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  const { WorkspaceScreen } = await import("./workspace-screen.tsx");
  const { rerender } = render(<WorkspaceScreen heading="Workspace">Open a workspace page.</WorkspaceScreen>);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Workspace");
  expect(screen.getByRole("main").textContent).toContain("Open a workspace page.");
  expect(screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")).toBe("#workspace-content");
  expect(screen.getByRole("link", { name: "Public site" }).getAttribute("href")).toBe("http://127.0.0.1:4321/");
  expect(screen.getByRole("link", { name: "Help" }).getAttribute("href")).toBe("http://127.0.0.1:4321/help");
  expect(document.title).toBe("Workspace | Slides");

  rerender(<WorkspaceScreen heading="Workspace unavailable">Reload to retry.</WorkspaceScreen>);
  expect(screen.getByRole("main").textContent).toContain("Reload to retry.");
  expect(document.title).toBe("Workspace unavailable | Slides");
});
