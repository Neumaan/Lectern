import { defaultLimits } from "@acme/config";
import { localStack as local } from "@acme/local-stack";
import { expect, test } from "@playwright/test";
import { approvedClerkToken, frontendClerkToken } from "../../tests/fakes/clerk.ts";
import {
  setClerkSessionStatus,
  workspaceListener as listener,
  workspaceOrigin,
} from "../../tests/playwright/workspace.ts";

const browserSession = `Bearer ${frontendClerkToken(workspaceOrigin)}`;

test("the workspace server stores a verified browser session only for its own origin", async ({ request }) => {
  const start = (headers: Record<string, string>) =>
    request.post(`${listener}/sign-in/session`, { headers, maxRedirects: 0 });

  const started = await start({
    origin: listener,
    "sec-fetch-site": "same-origin",
    authorization: browserSession,
    cookie: "__session=short; __client_uat=1; __session_8_aHv0Ay=short; __session=again",
  });
  expect(started.status()).toBe(204);
  expect(started.headers()["cache-control"]).toBe("no-store");
  const cookies = started.headersArray().filter(({ name }) => name.toLowerCase() === "set-cookie");
  const [session = "", ...cleared] = cookies.map(({ value }) => value);
  // The cookie outlives one token, so the server can renew it, but never the customer's maximum session age.
  const [attributes, maxAge] = session.split("; Max-Age=");
  expect(attributes).toBe(`lectern_session=${approvedClerkToken}; Path=/; HttpOnly; SameSite=Lax`);
  expect(Number(maxAge)).toBeGreaterThan(defaultLimits.workspaceSessionLifetimeSeconds);
  expect(Number(maxAge)).toBeLessThanOrEqual(defaultLimits.customerSessionMaxAgeSeconds);
  expect(cleared).toEqual(["__session=; Path=/; Max-Age=0", "__session_8_aHv0Ay=; Path=/; Max-Age=0"]);

  const refused = [
    { authorization: browserSession },
    { origin: "http://evil.example", authorization: browserSession },
    { origin: listener, "sec-fetch-site": "cross-site", authorization: browserSession },
    { origin: listener, authorization: `Bearer ${approvedClerkToken}` },
    { origin: listener, authorization: "Bearer invalid" },
    { origin: listener },
  ];
  for (const headers of refused) {
    const response = await start(headers);
    expect(response.status()).toBe(401);
    expect(response.headers()["set-cookie"]).toBeUndefined();
    expect(await response.text()).toBe("");
  }

  const read = await request.get(`${listener}/sign-in/session`, { maxRedirects: 0 });
  expect(read.status()).toBe(405);
  expect(read.headers()["allow"]).toBe("POST");
});

test("same-origin sign-out revokes the session, clears cookies, redirects to sign-in and blocks replay", async ({
  request,
}) => {
  const api = `http://${local.host}:${local.ports.api}`;
  try {
    const signOut = await request.post(`${listener}/sign-out`, {
      headers: {
        origin: listener,
        "sec-fetch-site": "same-origin",
        cookie: `lectern_session=${approvedClerkToken}; __session=short`,
      },
      maxRedirects: 0,
    });
    expect(signOut.status()).toBe(303);
    expect(signOut.headers()["location"]).toBe("/sign-in");
    expect(signOut.headers()["cache-control"]).toBe("no-store");
    const cookies = signOut.headersArray().filter(({ name }) => name.toLowerCase() === "set-cookie");
    expect(cookies.map(({ value }) => value)).toEqual([
      "lectern_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
      "__session=; Path=/; Max-Age=0",
    ]);

    const replayApi = await request.get(`${api}/private/session`, {
      headers: { authorization: `Bearer ${approvedClerkToken}` },
    });
    expect(replayApi.status()).toBe(401);

    const replayNav = await request.get(`${listener}/app`, {
      headers: { accept: "text/html", cookie: `lectern_session=${approvedClerkToken}` },
      maxRedirects: 0,
    });
    expect(replayNav.status()).toBe(302);
    expect(replayNav.headers()["location"]).toBe("/sign-in");
    expect(replayNav.headers()["set-cookie"]).toBe("lectern_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
  } finally {
    await setClerkSessionStatus(request, "active");
  }
});
