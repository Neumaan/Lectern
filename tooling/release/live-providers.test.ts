import { expect, onTestFinished, test } from "vitest";
import { createLocalHttpServerHarness, readRequestBody } from "../../tests/fakes/local-http-server.ts";
import { createCloudflareRelease, createRenderRelease } from "./live-providers.ts";

const candidate = "ab".repeat(32);
const retained = "023e105f-2a42-4f8b-a1c1-73f6a2a30c0f";
const deployment = "eac0a6f1-5213-4d67-bb86-aec78fc090c3";
const signal = () => AbortSignal.timeout(5_000);

test("Cloudflare activates only a retained version tagged with the requested SHA, at 100 percent", async () => {
  const server = createLocalHttpServerHarness();
  onTestFinished(() => server.close());
  const posts: string[] = [];
  const origin = await server.start((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url?.includes("/versions")) {
      res.end(
        JSON.stringify({ success: true, result: [{ id: retained, annotations: { "workers/tag": candidate } }] }),
      );
    } else if (req.method === "POST") {
      void readRequestBody(req).then((body) => {
        posts.push(body);
        return res.end(JSON.stringify({ success: true, result: { id: deployment } }));
      });
    } else {
      res.end(JSON.stringify({ success: true, result: { deployments: [] } }));
    }
  });
  const cloudflare = createCloudflareRelease({
    origin,
    token: "synthetic-token",
    deadlineMs: 500,
    accountId: "a".repeat(32),
  });
  await expect(
    cloudflare.activate({ target: "site", release: "cd".repeat(32), signal: signal() }),
  ).rejects.toThrow("No retained Worker version");
  await cloudflare.activate({ target: "site", release: candidate, signal: signal() });
  expect(posts.map((body): unknown => JSON.parse(body))).toEqual([
    { strategy: "percentage", versions: [{ version_id: retained, percentage: 100 }] },
  ]);
});

test("Render rolls back by the retained deploy ID and waits for the exact revision to become live", async () => {
  const server = createLocalHttpServerHarness();
  onTestFinished(() => server.close());
  const writes: string[] = [];
  const origin = await server.start((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/services/srv-fixture") {
      res.end(JSON.stringify({ name: "lectern-api-staging", branch: "stage", autoDeploy: "no" }));
    } else if (req.url?.includes("/deploys?")) {
      res.end(
        JSON.stringify([{ deploy: { id: "dep-retained", commit: { id: candidate }, status: "deactivated" } }]),
      );
    } else if (req.method === "POST") {
      void readRequestBody(req).then((body) => {
        writes.push(body);
        return res.end(JSON.stringify({ id: "dep-active", commit: { id: candidate }, status: "created" }));
      });
    } else {
      res.end(JSON.stringify({ id: "dep-active", commit: { id: candidate }, status: "live" }));
    }
  });
  const render = createRenderRelease({
    origin,
    token: "synthetic-token",
    deadlineMs: 500,
    serviceId: "srv-fixture",
  });
  await render.activate({ target: "api", release: candidate, signal: signal() });
  expect(writes.map((body): unknown => JSON.parse(body))).toEqual([{ deployId: "dep-retained" }]);
});
