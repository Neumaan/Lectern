import { expect, test } from "vitest";
import { createApi } from "./index.ts";

test("private preflight admits the configured workspace and rejects other origins", async () => {
  const workspaceOrigin = "https://app.example.test";
  const api = createApi(undefined, { workspaceOrigin });
  try {
    const preflight = (origin: string) =>
      api.inject({ method: "OPTIONS", url: "/private/session", headers: { origin } });
    const allowed = await preflight(workspaceOrigin);
    expect(allowed.statusCode).toBe(204);
    expect(allowed.headers["access-control-allow-origin"]).toBe(workspaceOrigin);
    expect(allowed.headers["access-control-allow-headers"]).toBe("authorization, content-type");
    expect(allowed.headers["cache-control"]).toBe("no-store");

    const denied = await preflight(`${workspaceOrigin}.example`);
    expect(denied.statusCode).toBe(403);
    expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
    expect(denied.headers["cache-control"]).toBe("no-store");
  } finally {
    await api.close();
  }
});
