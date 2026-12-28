import { expect, test } from "vitest";
import { createApiClient } from "../../index.ts";

test("uses the configured RPC origin and GET method for workspace bootstrap", async () => {
  const requests: { url: string; method: string }[] = [];
  const settings = { appName: "Lectern", artifactTypes: [{ key: "slides", label: "Slides" }] };
  const client = createApiClient({
    apiOrigin: "http://127.0.0.1:3999/",
    transport: (request) => {
      requests.push({ url: request.url, method: request.method });
      return Promise.resolve(
        new Response(JSON.stringify({ json: settings }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    },
  });
  expect(await client.workspace.bootstrap()).toEqual(settings);
  expect(requests).toEqual([{ url: "http://127.0.0.1:3999/rpc/workspace/bootstrap?data=%7B%7D", method: "GET" }]);
});
