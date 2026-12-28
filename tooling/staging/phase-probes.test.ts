import { expect, test } from "vitest";
import { createApi } from "../../apps/api/src/index.ts";
import { createHttpTransport, type SmokeTransport } from "../release/smoke.ts";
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
  expect(zap.env).toEqual({
    contexts: [
      {
        name: "phase-5-staging",
        urls: [
          "https://api-staging.owner.example",
          "https://staging.owner.example",
          "https://share-staging.owner.example",
          "https://app-staging.owner.example",
        ],
      },
    ],
    parameters: { failOnError: true, failOnWarning: true },
  });
  expect(zap.jobs[0]).toEqual({
    type: "passiveScan-config",
    parameters: { scanOnlyInScope: true },
    rules: [{ id: 10116, threshold: "off" }],
  });
  expect(zap.jobs[2]?.parameters).toEqual({ maxDuration: 1 });
  expect(zap.jobs[3]?.parameters).toEqual({
    template: "traditional-json",
    reportDir: ".",
    reportFile: "zap-passive.json",
  });
});

// Passes each response on as received, less its content type.
const withoutContentType =
  (transport: SmokeTransport): SmokeTransport =>
  async (method, url) => {
    const observed = await transport(method, url);
    if (observed === undefined) return undefined;
    const headers = new Headers([...observed.headers].filter(([name]) => name !== "content-type"));
    return { ...observed, headers };
  };

test("captures live API liveness in HAR and refuses a stale release", async () => {
  const api = createApi(undefined, { release: candidate });
  api.addHook("onSend", (_request, reply, _payload, done) => {
    reply.header("set-cookie", "synthetic=temporary-value; Secure; HttpOnly");
    done();
  });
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
    expect(archive.log.entries[0]?.response.headers).toContainEqual({
      name: "set-cookie",
      value: "synthetic=redacted; Secure; HttpOnly",
    });
    expect(JSON.stringify(archive)).not.toContain("temporary-value");
    await expect(captureTraffic(targets, "ef".repeat(32), transport)).rejects.toThrow(
      "Unexpected status or revision on api.",
    );
    // A response without a content type is archived as plain text.
    const plain = await captureTraffic(targets, candidate, withoutContentType(transport));
    expect(plain.log.entries[0]?.response.content).toEqual({
      size: 15,
      mimeType: "text/plain",
      text: '{"status":"ok"}',
    });
  } finally {
    await api.close();
  }
});
