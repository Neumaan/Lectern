import { expect, test } from "vitest";
import { createClerkWorkspaceAuth } from "@acme/auth";
import { approvedClerkToken, clerkFixture, frontendClerkToken } from "../../../tests/fakes/clerk.ts";
import { createMigratedPgliteDatabase } from "../../../tests/fakes/runtime-config-harness.ts";
import { createApi } from "./index.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";

const sessionLimits = loadOutboundBudgets({}).workspaceSession;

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

test("the workspace server exchanges a fresh browser session for a workspace session", async () => {
  const workspaceOrigin = "https://app.example.test";
  const clerk = clerkFixture(workspaceOrigin);
  const api = createApi(undefined, {
    workspaceOrigin,
    database: await createMigratedPgliteDatabase({ useRuntimeRole: true }),
    workspaceAuth: (accounts) =>
      createClerkWorkspaceAuth({ ...clerk.options, ...sessionLimits }, clerk.provider, accounts),
  });
  try {
    const exchange = (authorization: string, origin?: string) =>
      api.inject({
        method: "POST",
        url: "/private/session/exchange",
        headers: origin === undefined ? { authorization } : { authorization, origin },
      });
    const granted = await exchange(`Bearer ${frontendClerkToken(workspaceOrigin)}`);
    expect(granted.statusCode).toBe(200);
    expect(granted.headers["cache-control"]).toBe("no-store");
    expect(granted.json()).toEqual({ token: approvedClerkToken, maxAgeSeconds: 28_800 });

    const fromBrowser = await exchange(`Bearer ${frontendClerkToken(workspaceOrigin)}`, workspaceOrigin);
    const missing = await api.inject({
      method: "GET",
      url: "/private/missing",
      headers: { authorization: `Bearer ${approvedClerkToken}` },
    });
    expect(fromBrowser.statusCode).toBe(404);
    expect(fromBrowser.json()).toEqual(missing.json());

    const reused = await exchange(`Bearer ${approvedClerkToken}`);
    const signedOut = await exchange("Bearer invalid");
    expect(reused.statusCode).toBe(401);
    expect(signedOut.statusCode).toBe(401);
    expect(reused.json()).toEqual({ code: "UNAUTHORIZED", message: "Authentication required." });
    expect(clerk.minted).toEqual([28_800]);
  } finally {
    await api.close();
  }
}, 30_000);
