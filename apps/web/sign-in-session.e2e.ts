import { localStack as local } from "@acme/local-stack";
import { expect, test } from "@playwright/test";
import { approvedClerkToken, frontendClerkToken } from "../../tests/fakes/clerk.ts";
import { workspaceOrigin } from "../../tests/playwright/workspace.ts";

const listener = `http://${local.host}:${local.ports.web}`;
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
  expect(cookies.map(({ value }) => value)).toEqual([
    `lectern_session=${approvedClerkToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=28800`,
    "__session=; Path=/; Max-Age=0",
    "__session_8_aHv0Ay=; Path=/; Max-Age=0",
  ]);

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
