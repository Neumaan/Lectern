import { expect, test } from "vitest";
import { type contract, createApiClient, workspaceRpcMethods } from "../../index.ts";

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
