// @vitest-environment jsdom
import { defaultAuthorshipTheme } from "@acme/config";
import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { routePath, rpcJson, setupPageHarness } from "./tests/page-helpers.ts";

const harness = setupPageHarness(() => import("./workspace-palette.tsx"));
const root = document.documentElement;
let reported: string[] = [];

beforeEach(() => {
  reported = [];
  vi.stubGlobal("__SHELL_DEADLINE_MS__", 5_000);
  vi.stubGlobal("reportError", (error: unknown) => reported.push(error instanceof Error ? error.message : "?"));
});

afterEach(() => {
  root.removeAttribute("style");
  delete root.dataset["theme"];
});

test("applies the published palette and leaves the colour scheme to an explicit theme choice", async () => {
  const theme = structuredClone(defaultAuthorshipTheme);
  theme.light.primary = "#123456";
  root.dataset["theme"] = "dark";
  harness.fetchHarness.respondWith((input) =>
    routePath(input) === "/rpc/workspace/theme" ? rpcJson({ theme }) : new Response(null, { status: 404 }),
  );
  const { WorkspacePalette } = harness.state.page;
  render(<WorkspacePalette />);
  await waitFor(() => expect(root.getAttribute("style")).toContain("#123456"));
  expect(root.style.getPropertyValue("color-scheme")).toBe("");
  expect(reported).toEqual([]);
});

test("keeps the compiled palette and reports it when the published theme cannot be read", async () => {
  harness.fetchHarness.respondWith(() => new Response(null, { status: 503 }));
  const { WorkspacePalette } = harness.state.page;
  render(<WorkspacePalette />);
  await waitFor(() =>
    expect(reported).toEqual(["The page uses the default theme: the published value is unavailable."]),
  );
  expect(root.getAttribute("style")).toBeNull();
});
