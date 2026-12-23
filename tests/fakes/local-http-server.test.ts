import { afterEach, expect, test } from "vitest";
import { createLocalHttpServerHarness, readRequestBody } from "./local-http-server.ts";

const server = createLocalHttpServerHarness();
afterEach(() => server.close());

test("starts a local loopback HTTP server and reads request bodies", async () => {
  let captured = "";
  const base = await server.start((req, res) => {
    void readRequestBody(req).then((body) => {
      captured = body;
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("ok");
      return undefined;
    });
  });
  const response = await fetch(`${base}/echo`, { method: "POST", body: "hello" });
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("ok");
  expect(captured).toBe("hello");
});
