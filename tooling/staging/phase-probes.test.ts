import { expect, test } from "vitest";
import { createApi } from "../../apps/api/src/index.ts";
import { createHttpTransport } from "../release/smoke.ts";
import { captureTraffic, makeStagingProbes, renderK6, renderZap } from "./phase-probes.ts";

const candidate = "ab".repeat(32);
const scope = { STAGING_BASE_DOMAIN: "owner.example", RELEASE_CANDIDATE: candidate };

test("only derives fixed public routes on the approved staging hosts", () => {
  expect(makeStagingProbes(scope)).toEqual([
    { surface: "api", url: "https://api-staging.owner.example/healthz", status: 200 },
    { surface: "site", url: "https://staging.owner.example/", status: 200 },
    {
      surface: "guest",
      url: "https://share-staging.owner.example/unavailable-artifact/unavailable-content",
      status: 404,
    },
    { surface: "workspace", url: "https://app-staging.owner.example/sign-in", status: 200 },
  ]);
});

test.each(["https://owner.example", "owner.example/", "owner.example:443", "127.0.0.1", "owner.example\n"])(
  "rejects unsafe domain %j",
  (STAGING_BASE_DOMAIN) => {
    expect(() => makeStagingProbes({ ...scope, STAGING_BASE_DOMAIN })).toThrow(
      "Invalid staging rehearsal settings.",
    );
  },
);

test("sets fixed load limits and configures ZAP to import without sending requests", () => {
  const probes = makeStagingProbes(scope);
  const k6 = renderK6(probes, candidate);
  expect(k6).toContain('vus: 2, iterations: 32, maxDuration: "45s"');
  expect(k6).toContain('redirects: 0, timeout: "3000ms"');
  expect(k6).toContain(candidate);
  const zap = renderZap(probes);
  expect(zap.jobs.map(({ type }) => type)).toEqual(["passiveScan-config", "import", "passiveScan-wait", "report"]);
  expect(zap.jobs[1]?.parameters).toEqual({ type: "har", fileName: "traffic.har", sendRequests: false });
});

test("captures live API liveness in HAR and refuses a stale release", async () => {
  const api = createApi(undefined, { release: candidate });
  try {
    const origin = await api.listen({ host: "127.0.0.1", port: 0 });
    const targets = makeStagingProbes(scope).filter(({ surface }) => surface === "api");
    const transport = createHttpTransport({ deadlineMs: 3_000, resolve: (url) => new URL(url.pathname, origin) });
    const archive = await captureTraffic(targets, candidate, transport);
    expect(archive.log.entries).toMatchObject([
      {
        request: { url: "https://api-staging.owner.example/healthz" },
        response: { status: 200, content: { text: '{"status":"ok"}' } },
      },
    ]);
    await expect(captureTraffic(targets, "ef".repeat(32), transport)).rejects.toThrow(
      "Unexpected status or revision on api.",
    );
  } finally {
    await api.close();
  }
});
