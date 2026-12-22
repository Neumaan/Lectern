import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

test("creates a typed oRPC query client pointed at the configured API origin", async () => {
  vi.stubGlobal("__API_ORIGIN__", "http://127.0.0.1:4100");
  const { createWorkspaceClient } = await import("./workspace-client.ts");
  const created = createWorkspaceClient("http://127.0.0.1:4100");
  const options = created.orpc.workspace.bootstrap.queryOptions();
  expect(options.queryKey[0]).toEqual(["workspace", "bootstrap"]);
  expect(created.queryClient.getDefaultOptions().queries?.retry).toBe(false);
  expect(created.queryClient.getDefaultOptions().queries?.refetchOnWindowFocus).toBe(false);
});
