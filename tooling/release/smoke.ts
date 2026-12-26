import { privateSessionPath } from "@acme/api-contract";
import { APP_ROUTES, publicBrandingPath, releaseIdentityHeader } from "@acme/config";
import { safeFetch } from "@acme/http";
import { livenessPath, readinessPath } from "../../apps/api/src/probes.ts";

export const releaseSurfaces = ["api", "site", "share", "workspace"] as const;
export type ReleaseSurface = (typeof releaseSurfaces)[number];
export type ReleaseIdentities = Record<ReleaseSurface, string | null>;

type Method = "GET" | "POST";
type Observation = { status: number; headers: Headers; body: string };
/** Sends one request and returns the response exactly as received, or `undefined` when the host is unreachable. */
export type SmokeTransport = (method: Method, url: URL) => Promise<Observation | undefined>;

export type SmokePlan = {
  candidate: string;
  origins: Record<ReleaseSurface, string>;
  /** A guest content route that must render the unavailable state. */
  guestPath: string;
  /** Operator routes that no hosted deployment may serve. */
  adminRoutes: readonly { method: Method; path: string }[];
};

type FindingCategory =
  | "release-identity"
  | "smoke"
  | "https"
  | "cache"
  | "indexing"
  | "route-isolation"
  | "admin-routes";
export type SmokeReport = {
  candidate: string;
  qualified: boolean;
  identities: ReleaseIdentities;
  /** Sanitized findings per check. They name surfaces and paths, never hosts. An empty list passed. */
  findings: Record<FindingCategory, string[]>;
};

type Probe = {
  surface: ReleaseSurface;
  path: string;
  method?: Method;
  status: number;
  category: "smoke" | "route-isolation" | "admin-routes";
  cache?: string;
  location?: string;
  indexing?: boolean;
};

const noStore = "no-store";
const fingerprintedAsset = /(?:href|src)="(\/_astro\/[^"/]+\.[\w-]{8}\.(?:css|js))"/u;

export function createHttpTransport(options: { deadlineMs: number; resolve?: (url: URL) => URL }): SmokeTransport {
  const resolve = options.resolve ?? ((url: URL) => url);
  return async (method, url) => {
    const result = await safeFetch(resolve(url).href, {
      method,
      raw: true,
      observe: true,
      deadlineMs: options.deadlineMs,
      maxAttempts: 1,
    });
    if (result.isErr()) return undefined;
    const { status, headers, bytes } = result.value;
    return { status, headers, body: new TextDecoder().decode(bytes) };
  };
}

function identityProbes(guestPath: string): Probe[] {
  const common = { status: 200, category: "smoke", indexing: true } as const;
  return [
    { ...common, surface: "api", path: livenessPath, cache: noStore, indexing: false },
    { ...common, surface: "site", path: APP_ROUTES.home, cache: "public, no-cache" },
    { ...common, surface: "share", path: guestPath, status: 404, cache: noStore },
    { ...common, surface: "workspace", path: "/sign-in", cache: noStore },
  ];
}

function isolationProbes(plan: SmokePlan, asset: string | undefined): Probe[] {
  const isolated = { status: 404, category: "route-isolation", cache: noStore } as const;
  const signIn = { status: 302, location: "/sign-in", cache: noStore } as const;
  return [
    { surface: "api", path: readinessPath, status: 404, category: "smoke", cache: noStore },
    { surface: "api", path: publicBrandingPath, status: 200, category: "smoke", cache: noStore },
    { surface: "api", path: privateSessionPath, status: 401, category: "route-isolation", cache: noStore },
    ...(asset === undefined
      ? []
      : ([
          {
            surface: "site",
            path: asset,
            status: 200,
            category: "smoke",
            cache: "public, max-age=31536000, immutable",
          },
          { ...isolated, surface: "share", path: asset },
        ] satisfies Probe[])),
    { ...isolated, surface: "site", path: plan.guestPath },
    { ...isolated, surface: "share", path: APP_ROUTES.home },
    { ...signIn, surface: "workspace", path: APP_ROUTES.workspace, category: "smoke" },
    {
      ...signIn,
      surface: "workspace",
      path: `${APP_ROUTES.workspace}/unknown-destination`,
      category: "route-isolation",
    },
    ...plan.adminRoutes.map(
      (route) => ({ ...route, surface: "api", status: 404, category: "admin-routes" }) as const,
    ),
  ];
}

function emptyFindings(): SmokeReport["findings"] {
  return {
    "release-identity": [],
    smoke: [],
    https: [],
    cache: [],
    indexing: [],
    "route-isolation": [],
    "admin-routes": [],
  };
}

function headerFindings(probe: Probe, observed: Observation, label: string, findings: SmokeReport["findings"]) {
  const cache = observed.headers.get("cache-control");
  if (probe.cache !== undefined && cache !== probe.cache) {
    findings.cache.push(`${label} sent cache-control ${cache ?? "nothing"}, expected ${probe.cache}.`);
  }
  if (probe.location !== undefined && observed.headers.get("location") !== probe.location) {
    findings["route-isolation"].push(`${label} redirected elsewhere, expected ${probe.location}.`);
  }
  if (probe.indexing === true && observed.headers.get("x-robots-tag") !== "noindex, nofollow") {
    findings.indexing.push(`${label} omitted X-Robots-Tag noindex, nofollow.`);
  }
}

function evaluate(probe: Probe, observed: Observation | undefined, findings: SmokeReport["findings"]) {
  const label = `${probe.surface} ${probe.method ?? "GET"} ${probe.path}`;
  if (observed === undefined) {
    findings.smoke.push(`${label} was unreachable.`);
    return;
  }
  if (observed.status !== probe.status) {
    findings[probe.category].push(`${label} answered ${observed.status}, expected ${probe.status}.`);
  }
  headerFindings(probe, observed, label, findings);
}

const probeUrl = (origins: SmokePlan["origins"], probe: Probe) => new URL(probe.path, origins[probe.surface]);

async function observeIdentityProbes(origins: SmokePlan["origins"], guestPath: string, transport: SmokeTransport) {
  const identities: ReleaseIdentities = { api: null, site: null, share: null, workspace: null };
  const observations: [Probe, Observation | undefined][] = [];
  for (const probe of identityProbes(guestPath)) {
    const observed = await transport("GET", probeUrl(origins, probe));
    identities[probe.surface] = observed?.headers.get(releaseIdentityHeader) ?? null;
    observations.push([probe, observed]);
  }
  return { identities, observations };
}

/** Reads the release identity each surface reports. A surface that cannot be reached or names none is `null`. */
export async function observeReleaseIdentities(
  origins: SmokePlan["origins"],
  guestPath: string,
  transport: SmokeTransport,
): Promise<ReleaseIdentities> {
  return (await observeIdentityProbes(origins, guestPath, transport)).identities;
}

function deploymentFindings(plan: SmokePlan, identities: ReleaseIdentities, findings: SmokeReport["findings"]) {
  for (const surface of releaseSurfaces) {
    if (new URL(plan.origins[surface]).protocol !== "https:") {
      findings.https.push(`${surface} origin does not use HTTPS.`);
    }
    const identity = identities[surface];
    if (identity !== plan.candidate) {
      findings["release-identity"].push(
        `${surface} serves ${identity ?? "no release identity"}, expected ${plan.candidate}.`,
      );
    }
  }
}

/** Checks a deployed candidate. Only a report with no findings on any surface qualifies the release. */
export async function runReleaseSmoke(plan: SmokePlan, transport: SmokeTransport): Promise<SmokeReport> {
  const findings = emptyFindings();
  const { identities, observations } = await observeIdentityProbes(plan.origins, plan.guestPath, transport);
  let asset: string | undefined;
  for (const [probe, observed] of observations) {
    evaluate(probe, observed, findings);
    if (probe.surface === "site" && observed !== undefined) asset = fingerprintedAsset.exec(observed.body)?.[1];
  }
  if (asset === undefined) findings.cache.push("site GET / links no fingerprinted asset.");
  for (const probe of isolationProbes(plan, asset)) {
    evaluate(probe, await transport(probe.method ?? "GET", probeUrl(plan.origins, probe)), findings);
  }
  deploymentFindings(plan, identities, findings);
  const qualified = Object.values(findings).every((list) => list.length === 0);
  return { candidate: plan.candidate, qualified, identities, findings };
}
