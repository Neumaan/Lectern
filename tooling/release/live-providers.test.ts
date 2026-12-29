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
    budget: { deadlineMs: 500, maxAttempts: 1 },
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

test("Cloudflare accepts an active release only when its retained version has all traffic", async () => {
  const server = createLocalHttpServerHarness();
  onTestFinished(() => server.close());
  let percentage = 100;
  const requests: string[] = [];
  const origin = await server.start((req, res) => {
    requests.push(req.method ?? "");
    res.setHeader("content-type", "application/json");
    const result = req.url?.includes("/versions")
      ? [{ id: deployment }, { id: retained, annotations: { "workers/tag": candidate } }]
      : { deployments: [{ id: deployment, versions: [{ version_id: retained, percentage }] }] };
    res.end(JSON.stringify({ success: true, result }));
  });
  const cloudflare = createCloudflareRelease({
    origin,
    token: "synthetic-token",
    budget: { deadlineMs: 500, maxAttempts: 1 },
    accountId: "a".repeat(32),
  });
  await expect(cloudflare.activeId("site", candidate, signal())).resolves.toBe(deployment);
  await cloudflare.activate({ target: "site", release: candidate, signal: signal() });
  percentage = 50;
  await expect(cloudflare.activeId("site", candidate, signal())).rejects.toThrow(
    "Expected one active Worker version",
  );
  await expect(cloudflare.activate({ target: "api", release: candidate, signal: signal() })).rejects.toThrow(
    "Cannot activate the API through Cloudflare.",
  );
  expect(requests).toEqual(Array<string>(6).fill("GET"));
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
    budget: { deadlineMs: 500, maxAttempts: 1 },
    serviceId: "srv-fixture",
  });
  await render.activate({ target: "api", release: candidate, signal: signal() });
  expect(writes.map((body): unknown => JSON.parse(body))).toEqual([{ deployId: "dep-retained" }]);
});

test("Render refuses an unrelated deploy and leaves an already active release in place", async () => {
  const server = createLocalHttpServerHarness();
  onTestFinished(() => server.close());
  const other = "cd".repeat(32);
  const writes: string[] = [];
  const origin = await server.start((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.method === "POST") {
      writes.push(req.url ?? "");
      res.end(JSON.stringify({ id: "dep-other", commit: { id: other }, status: "created" }));
    } else if (req.url === "/services/srv-fixture") {
      res.end(JSON.stringify({ name: "lectern-api-staging", branch: "stage", autoDeployTrigger: "off" }));
    } else {
      res.end(JSON.stringify([{ deploy: { id: "dep-active", commit: { id: candidate }, status: "live" } }]));
    }
  });
  const render = createRenderRelease({
    origin,
    token: "synthetic-token",
    budget: { deadlineMs: 500, maxAttempts: 1 },
    serviceId: "srv-fixture",
  });
  await expect(render.activeId(candidate, signal())).resolves.toBe("dep-active");
  await expect(render.activeId(other, signal())).rejects.toThrow("Render is serving a different release.");
  await render.activate({ target: "api", release: candidate, signal: signal() });
  await expect(render.activate({ target: "api", release: other, signal: signal() })).rejects.toThrow(
    "No retained Render deploy matches the release.",
  );
  await expect(render.activate({ target: "site", release: candidate, signal: signal() })).rejects.toThrow(
    "Only the API can be activated through Render.",
  );
  await expect(render.deploy(candidate, signal())).rejects.toThrow("Render deploy named a different release.");
  expect(writes).toEqual(["/services/srv-fixture/deploys"]);
});

test("a provider read retries within the budget it is given, and a provider write never does", async () => {
  const server = createLocalHttpServerHarness();
  onTestFinished(() => server.close());
  const requests: string[] = [];
  const origin = await server.start((req, res) => {
    requests.push(`${req.method ?? ""} ${req.url ?? ""}`);
    res.setHeader("content-type", "application/json");
    const firstRead = req.method === "GET" && requests.length === 1;
    res.statusCode = firstRead || req.method === "POST" ? 503 : 200;
    res.end(JSON.stringify({ name: "lectern-api-staging", branch: "stage", autoDeploy: "no" }));
  });
  const render = createRenderRelease({
    origin,
    token: "synthetic-token",
    budget: { deadlineMs: 2_000, maxAttempts: 3, baseBackoffMs: 1, maxBackoffMs: 2 },
    serviceId: "srv-fixture",
  });
  await expect(render.deploy(candidate, signal())).rejects.toThrow("Release provider call failed");
  expect(requests).toEqual([
    "GET /services/srv-fixture",
    "GET /services/srv-fixture",
    "POST /services/srv-fixture/deploys",
  ]);
});
