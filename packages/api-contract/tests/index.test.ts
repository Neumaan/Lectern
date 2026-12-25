import { expect, test } from "vitest";
import { contract, createApiClient, workspaceRpcMethods } from "../index.ts";

test("declares GET workspace bootstrap output with only approved fields", () => {
  const route = contract.workspace.bootstrap["~orpc"].route;
  expect(route.method).toBe("GET");
  expect(route.path).toBe("/workspace/bootstrap");
  const client = createApiClient({ apiOrigin: "http://127.0.0.1:3000" });
  expect(typeof client.workspace.bootstrap).toBe("function");
});

test("uses the configured RPC origin and GET method for workspace bootstrap", async () => {
  const requests: { url: string; method: string }[] = [];
  const client = createApiClient({
    apiOrigin: "http://127.0.0.1:3999/",
    transport: (request) => {
      requests.push({ url: request.url, method: request.method });
      return Promise.resolve(
        new Response(
          JSON.stringify({
            json: { appName: "Lectern", artifactTypes: [{ key: "slides", label: "Slides" }] },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
    },
  });
  const result = await client.workspace.bootstrap();
  expect(requests).toEqual([{ url: "http://127.0.0.1:3999/rpc/workspace/bootstrap?data=%7B%7D", method: "GET" }]);
  expect(result).toEqual({
    appName: "Lectern",
    artifactTypes: [{ key: "slides", label: "Slides" }],
  });
});

test("publishes the method the client sends for each workspace RPC path", async () => {
  const sent = new Map<string, string>();
  const client = createApiClient({
    apiOrigin: "http://127.0.0.1:3999",
    transport: (request) => {
      sent.set(new URL(request.url).pathname, request.method);
      return Promise.resolve(new Response(JSON.stringify({ json: {} }), { status: 200 }));
    },
  });
  const names: Array<keyof typeof contract.workspace> = [
    "bootstrap",
    "theme",
    "content",
    "features",
    "localization",
  ];
  await Promise.allSettled(names.map((name) => client.workspace[name]()));
  expect([...workspaceRpcMethods]).toEqual([
    ["/rpc/workspace/bootstrap", "GET"],
    ["/rpc/workspace/theme", "GET"],
    ["/rpc/workspace/content", "GET"],
    ["/rpc/workspace/features", "GET"],
    ["/rpc/workspace/localization", "GET"],
  ]);
  expect(new Map(workspaceRpcMethods)).toEqual(sent);
});
