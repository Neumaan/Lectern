import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  releaseIdentityHeader,
  releaseIdentitySchema,
  stagingAddresses,
  stagingBaseDomainSchema,
  stagingRehearsalLimits,
} from "@acme/config";
import { z } from "zod";
import { unavailableGuestPath } from "../release/settings.ts";
import { createHttpTransport, identityProbes, type SmokeTransport } from "../release/smoke.ts";

const settings = z.object({
  STAGING_BASE_DOMAIN: stagingBaseDomainSchema,
  RELEASE_CANDIDATE: releaseIdentitySchema,
});
type Probe = Pick<ReturnType<typeof identityProbes>[number], "surface" | "status"> & { url: string };
const { vus, requests, seconds, timeoutMs } = stagingRehearsalLimits;

function stagingSettings(raw: unknown) {
  const parsed = settings.safeParse(raw);
  if (!parsed.success) throw new Error("Invalid staging rehearsal settings.");
  return parsed.data;
}

export function makeStagingProbes(raw: unknown): Probe[] {
  const { STAGING_BASE_DOMAIN: domain } = stagingSettings(raw);
  const { origins } = stagingAddresses(domain);
  return identityProbes(unavailableGuestPath).map(({ surface, path, status }) => ({
    surface,
    url: `${origins[surface]}${path}`,
    status,
  }));
}

export function renderK6(probes: Probe[], candidate: string) {
  return `import http from "k6/http";
import { check, sleep } from "k6";
import exec from "k6/execution";

const probes = ${JSON.stringify(probes)};
const candidate = ${JSON.stringify(candidate)};
export const options = {
  scenarios: { rehearsal: { executor: "shared-iterations", vus: ${vus}, iterations: ${requests}, maxDuration: "${seconds}s", gracefulStop: "0s" } },
  discardResponseBodies: true,
  thresholds: { checks: [{ threshold: "rate==1", abortOnFail: true }], http_reqs: ["count==${requests}"] },
};

export default function () {
  if (exec.scenario.iterationInTest >= ${requests}) exec.test.abort("Request budget exhausted");
  const probe = probes[exec.scenario.iterationInTest % probes.length];
  const response = http.get(probe.url, {
    redirects: 0, timeout: "${timeoutMs}ms", tags: { name: probe.surface },
    responseCallback: http.expectedStatuses(probe.status),
  });
  const identity = Object.keys(response.headers).find((name) => name.toLowerCase() === ${JSON.stringify(releaseIdentityHeader)});
  check(response, {
    "expected status": (result) => result.status === probe.status,
    "expected release": (result) => result.headers[identity] === candidate,
  }, { surface: probe.surface });
  sleep(1);
}
`;
}

export function renderZap(probes: Probe[]) {
  return {
    env: {
      contexts: [{ name: "phase-5-staging", urls: probes.map(({ url }) => new URL(url).origin) }],
      parameters: { failOnError: true, failOnWarning: true },
    },
    jobs: [
      // Rule 10116 checks the scanner's version over the network, independent of the app.
      {
        type: "passiveScan-config",
        parameters: { scanOnlyInScope: true },
        rules: [{ id: 10116, threshold: "off" }],
      },
      { type: "import", parameters: { type: "har", fileName: "traffic.har", sendRequests: false } },
      { type: "passiveScan-wait", parameters: { maxDuration: 1 } },
      {
        type: "report",
        parameters: { template: "traditional-json", reportDir: ".", reportFile: "zap-passive.json" },
      },
    ],
  };
}

const httpVersion = "HTTP/1.1";

function harHeaders(headers: Headers) {
  const excluded = new Set(["content-encoding", "content-length", "transfer-encoding", "set-cookie"]);
  const cooked = [...headers].filter(([name]) => !excluded.has(name)).map(([name, value]) => ({ name, value }));
  const cookies = headers.getSetCookie().map((value) => ({
    name: "set-cookie",
    value: value.replace(/=[^;]*/u, "=redacted"),
  }));
  return [...cooked, ...cookies];
}

export async function captureTraffic(probes: Probe[], candidate: string, transport: SmokeTransport) {
  const entries = [];
  for (const { surface, url, status } of probes) {
    const started = performance.now();
    const response = await transport("GET", new URL(url));
    const time = Math.round(performance.now() - started);
    if (response?.status !== status || response.headers.get(releaseIdentityHeader) !== candidate) {
      throw new Error(`Unexpected status or revision on ${surface}.`);
    }
    const size = Buffer.byteLength(response.body);
    entries.push({
      startedDateTime: new Date(performance.timeOrigin + started).toISOString(),
      time,
      request: {
        method: "GET",
        url,
        httpVersion,
        headers: [],
        cookies: [],
        queryString: [],
        headersSize: -1,
        bodySize: 0,
      },
      response: {
        status,
        statusText: "",
        httpVersion,
        cookies: [],
        headersSize: -1,
        bodySize: size,
        redirectURL: "",
        headers: harHeaders(response.headers),
        content: { size, mimeType: response.headers.get("content-type") ?? "text/plain", text: response.body },
      },
      cache: {},
      timings: { send: 0, wait: time, receive: 0 },
    });
  }
  return { log: { version: "1.2", creator: { name: "Lectern staging rehearsal", version: "1" }, entries } };
}

async function prepare() {
  const { RELEASE_CANDIDATE: candidate } = stagingSettings(process.env);
  const probes = makeStagingProbes(process.env);
  const archive = await captureTraffic(probes, candidate, createHttpTransport({ deadlineMs: timeoutMs }));
  const output = await mkdtemp(join(tmpdir(), "slides-phase5-"));
  const artifacts = {
    "load.js": renderK6(probes, candidate),
    "zap-passive.yaml": JSON.stringify(renderZap(probes)),
    "traffic.har": JSON.stringify(archive),
  };
  for (const [name, contents] of Object.entries(artifacts)) {
    await writeFile(join(output, name), contents, { flag: "wx", mode: 0o600 });
  }
  process.stdout.write(`Captured ${probes.length} anonymous responses for ${candidate} in ${output}.\n`);
}

if (import.meta.main) {
  try {
    z.tuple([]).parse(process.argv.slice(2));
    await prepare();
  } catch {
    process.stderr.write(
      "Could not prepare Phase 5 rehearsals. Check staging settings, response status and identity, and access to the system temp directory.\n",
    );
    process.exitCode = 1;
  }
}
