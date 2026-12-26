import { get, type IncomingHttpHeaders } from "node:http";
import { afterEach, expect, test } from "vitest";
import { createLocalHttpServerHarness } from "../../tests/fakes/local-http-server.ts";
import { guardWorkspace } from "./workspace-access.ts";

const server = createLocalHttpServerHarness();
afterEach(() => server.close());

function request(url: string) {
  return new Promise<{ status: number | undefined; headers: IncomingHttpHeaders }>((resolve, reject) => {
    get(url, { agent: false, headers: { accept: "text/html" } }, (response) => {
      response.resume();
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers }));
    }).on("error", reject);
  });
}

async function startGuard(release: string | undefined) {
  const guard = guardWorkspace("http://127.0.0.1:9", false, release);
  return server.start((req, res) => guard(req, res, () => res.end("document")));
}

test("names the release identity on sign-in, redirects and missing pages", async () => {
  const release = "5e316f6a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e";
  const origin = await startGuard(release);
  const signIn = await request(`${origin}/sign-in`);
  expect(signIn.status).toBe(200);
  expect(signIn.headers["x-release-identity"]).toBe(release);
  const redirected = await request(`${origin}/app/private-destination`);
  expect(redirected.status).toBe(302);
  expect(redirected.headers.location).toBe("/sign-in");
  expect(redirected.headers["x-release-identity"]).toBe(release);
});

test("omits the release identity from an unidentified local build", async () => {
  const origin = await startGuard(undefined);
  expect((await request(`${origin}/sign-in`)).headers["x-release-identity"]).toBeUndefined();
});
