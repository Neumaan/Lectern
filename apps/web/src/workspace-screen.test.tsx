// @vitest-environment jsdom
import { defaultPublicContent } from "@acme/config";
import { screen } from "@testing-library/dom";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const { titleTemplate } = defaultPublicContent.copy;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetModules();
});

test("renders workspace navigation and reflects the current screen in the title", async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  const { WorkspaceScreen } = await import("./workspace-screen.tsx");
  const { rerender } = render(
    <WorkspaceScreen heading="Workspace" titleTemplate={titleTemplate}>
      Open a workspace page.
    </WorkspaceScreen>,
  );
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Workspace");
  expect(screen.getByRole("main").textContent).toContain("Open a workspace page.");
  expect(screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")).toBe("#workspace-content");
  expect(screen.getByRole("link", { name: "Public site" }).getAttribute("href")).toBe("http://127.0.0.1:4321/");
  expect(screen.getByRole("link", { name: "Help" }).getAttribute("href")).toBe("http://127.0.0.1:4321/help");
  expect(document.title).toBe("Workspace | Lectern");
  expect(screen.getByRole("main").getAttribute("tabindex")).toBe("-1");

  rerender(
    <WorkspaceScreen heading="Workspace unavailable" titleTemplate={titleTemplate}>
      Reload to retry.
    </WorkspaceScreen>,
  );
  expect(screen.getByRole("main").textContent).toContain("Reload to retry.");
  expect(document.title).toBe("Workspace unavailable | Lectern");
});

test("uses relative links when the workspace is served from the public site origin", async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", window.location.origin);
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  const { WorkspaceScreen } = await import("./workspace-screen.tsx");
  render(
    <WorkspaceScreen heading="Workspace" titleTemplate={titleTemplate}>
      Same origin.
    </WorkspaceScreen>,
  );
  expect(screen.getByRole("link", { name: "Public site" }).getAttribute("href")).toBe("/");
  expect(screen.getByRole("link", { name: "Help" }).getAttribute("href")).toBe("/help");
});

test("titles the page with the published title template", async () => {
  vi.stubGlobal("__PUBLIC_SITE_ORIGIN__", "http://127.0.0.1:4321");
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:3000");
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 10_000);
  const { WorkspaceScreen } = await import("./workspace-screen.tsx");
  render(
    <WorkspaceScreen appName="Studio" heading="Sign in" titleTemplate="{appName} · {heading}">
      Sign in to continue.
    </WorkspaceScreen>,
  );
  expect(document.title).toBe("Studio · Sign in");
});
