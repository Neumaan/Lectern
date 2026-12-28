import { privateSessionPath } from "@acme/api-contract";
import { APP_ROUTES, cacheControl, publicBrandingPath, releaseIdentityHeader } from "@acme/config";
import { safeFetch } from "@acme/http";
import { z } from "zod";
import { livenessPath, readinessPath } from "../../apps/api/src/probes.ts";

export const releaseSurfaces = ["api", "site", "guest", "workspace"] as const;
type ReleaseSurface = (typeof releaseSurfaces)[number];
export type ReleaseIdentities = Record<ReleaseSurface, string | null>;

const methods = ["GET", "POST"] as const;
type Method = (typeof methods)[number];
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

const surfaceSchema = z.enum(releaseSurfaces);
const route = { surface: surfaceSchema, method: z.enum(methods), path: z.string().startsWith("/") };
const wrongStatus = (category: "status" | "isolation" | "admin-route") =>
  z.strictObject({ category: z.literal(category), ...route, expected: z.int(), observed: z.int() });

/**
 * One reason a release failed smoke. Categories are kebab-case, like every release reason:
 * `unreachable` (no response), `status` (a smoke probe answered the wrong status), `isolation` (a host
 * served another host's route), `admin-route` (an operator route answered), `redirect` (a signed-out path
 * did not redirect to sign-in), `cache` and `indexing` (wrong headers), `asset` (the home page links no
 * fingerprinted asset), `https` (a plain-HTTP origin) and `identity` (a surface serves another release).
 * Findings name surfaces and paths, never hosts.
 */
export const smokeFindingSchema = z.discriminatedUnion("category", [
  z.strictObject({ category: z.literal("unreachable"), ...route }),
  wrongStatus("status"),
  wrongStatus("isolation"),
  wrongStatus("admin-route"),
  z.strictObject({ category: z.literal("redirect"), ...route, expected: z.string() }),
  z.strictObject({
    category: z.literal("cache"),
    ...route,
    expected: z.string(),
    observed: z.string().nullable(),
  }),
  z.strictObject({ category: z.literal("indexing"), ...route }),
  z.strictObject({ category: z.literal("asset"), ...route }),
  z.strictObject({ category: z.literal("https"), surface: surfaceSchema }),
  z.strictObject({
    category: z.literal("identity"),
    surface: surfaceSchema,
    expected: z.string(),
    observed: z.string().nullable(),
  }),
]);
export type SmokeFinding = z.infer<typeof smokeFindingSchema>;

const smokeReportSchema = z.strictObject({
  candidate: z.string(),
  /** True only when `findings` is empty. */
  qualified: z.boolean(),
  identities: z.record(surfaceSchema, z.string().nullable()),
  findings: z.array(smokeFindingSchema),
});
export type SmokeReport = z.infer<typeof smokeReportSchema>;

/** Validates a smoke report from any source, such as the smoke job's `report` output. */
export function parseSmokeReport(raw: unknown): SmokeReport {
  const parsed = smokeReportSchema.safeParse(raw);
  if (!parsed.success) throw new Error("Invalid release smoke report.");
  return parsed.data;
}

type RouteFinding = Exclude<SmokeFinding, { category: "https" | "identity" }>;

function routeOutcome(finding: RouteFinding): string {
  switch (finding.category) {
    case "unreachable":
      return "was unreachable.";
    case "redirect":
      return `redirected elsewhere, expected ${finding.expected}.`;
    case "cache":
      return `sent cache-control ${finding.observed ?? "nothing"}, expected ${finding.expected}.`;
    case "indexing":
      return "omitted X-Robots-Tag noindex, nofollow.";
    case "asset":
      return "links no fingerprinted asset.";
    case "status":
    case "isolation":
    case "admin-route":
      return `answered ${finding.observed}, expected ${finding.expected}.`;
  }
}

/** One sentence for the job summary. */
export function describeSmokeFinding(finding: SmokeFinding): string {
  if (finding.category === "https") return `${finding.surface} origin does not use HTTPS.`;
  if (finding.category === "identity") {
    return `${finding.surface} serves ${finding.observed ?? "no release identity"}, expected ${finding.expected}.`;
  }
  return `${finding.surface} ${finding.method} ${finding.path} ${routeOutcome(finding)}`;
}

type Probe = {
  surface: ReleaseSurface;
  path: string;
  method?: Method;
  status: number;
  category: "status" | "isolation" | "admin-route";
  cache?: string;
  location?: string;
  indexing?: boolean;
};

const { noStore } = cacheControl;
const fingerprintedAsset = /(?:href|src)="(\/_astro\/[^"/]+\.[\w-]{8}\.(?:css|js))"/u;

export function createHttpTransport(options: {
  deadlineMs: number;
  resolve?: (url: URL) => URL;
  signal?: AbortSignal;
}): SmokeTransport {
  const resolve = options.resolve ?? ((url: URL) => url);
  return async (method, url) => {
    const result = await safeFetch(resolve(url).href, {
      method,
      raw: true,
      observe: true,
      deadlineMs: options.deadlineMs,
      maxAttempts: 1,
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
    if (result.isErr()) return undefined;
    const { status, headers, bytes } = result.value;
    return { status, headers, body: new TextDecoder().decode(bytes) };
  };
}

export function identityProbes(guestPath: string): Probe[] {
  const common = { status: 200, category: "status", indexing: true } as const;
  return [
    { ...common, surface: "api", path: livenessPath, cache: noStore, indexing: false },
    { ...common, surface: "site", path: APP_ROUTES.home, cache: cacheControl.revalidate },
    { ...common, surface: "guest", path: guestPath, status: 404, cache: noStore },
    { ...common, surface: "workspace", path: APP_ROUTES.signIn, cache: noStore },
  ];
}

function isolationProbes(plan: SmokePlan, asset: string | undefined): Probe[] {
  const isolated = { status: 404, category: "isolation", cache: noStore } as const;
  const signIn = { status: 302, location: APP_ROUTES.signIn, cache: noStore } as const;
  return [
    { surface: "api", path: readinessPath, status: 404, category: "status", cache: noStore },
    { surface: "api", path: publicBrandingPath, status: 200, category: "status", cache: noStore },
    { surface: "api", path: privateSessionPath, status: 401, category: "isolation", cache: noStore },
    ...(asset === undefined
      ? []
      : ([
          {
            surface: "site",
            path: asset,
            status: 200,
            category: "status",
            cache: cacheControl.immutable,
          },
          { ...isolated, surface: "guest", path: asset },
        ] satisfies Probe[])),
    { ...isolated, surface: "site", path: plan.guestPath },
    { ...isolated, surface: "guest", path: APP_ROUTES.home },
    { ...signIn, surface: "workspace", path: APP_ROUTES.workspace, category: "status" },
    {
      ...signIn,
      surface: "workspace",
      path: `${APP_ROUTES.workspace}/unknown-destination`,
      category: "isolation",
    },
    ...plan.adminRoutes.map(
      (route) => ({ ...route, surface: "api", status: 404, category: "admin-route" }) as const,
    ),
  ];
}

function headerFindings(probe: Probe, observed: Observation, findings: SmokeFinding[]) {
  const at = { surface: probe.surface, method: probe.method ?? "GET", path: probe.path };
  const cache = observed.headers.get("cache-control");
  if (probe.cache !== undefined && cache !== probe.cache) {
    findings.push({ category: "cache", ...at, expected: probe.cache, observed: cache });
  }
  if (probe.location !== undefined && observed.headers.get("location") !== probe.location) {
    findings.push({ category: "redirect", ...at, expected: probe.location });
  }
  if (probe.indexing === true && observed.headers.get("x-robots-tag") !== "noindex, nofollow") {
    findings.push({ category: "indexing", ...at });
  }
}

function evaluate(probe: Probe, observed: Observation | undefined, findings: SmokeFinding[]) {
  const at = { surface: probe.surface, method: probe.method ?? "GET", path: probe.path };
  if (observed === undefined) {
    findings.push({ category: "unreachable", ...at });
    return;
  }
  if (observed.status !== probe.status) {
    findings.push({ category: probe.category, ...at, expected: probe.status, observed: observed.status });
  }
  headerFindings(probe, observed, findings);
}

const probeUrl = (origins: SmokePlan["origins"], probe: Probe) => new URL(probe.path, origins[probe.surface]);

async function observeIdentityProbes(origins: SmokePlan["origins"], guestPath: string, transport: SmokeTransport) {
  const identities: ReleaseIdentities = { api: null, site: null, guest: null, workspace: null };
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

function deploymentFindings(plan: SmokePlan, identities: ReleaseIdentities, findings: SmokeFinding[]) {
  for (const surface of releaseSurfaces) {
    if (new URL(plan.origins[surface]).protocol !== "https:") findings.push({ category: "https", surface });
    const identity = identities[surface];
    if (identity !== plan.candidate) {
      findings.push({ category: "identity", surface, expected: plan.candidate, observed: identity });
    }
  }
}

/** Checks a deployed candidate. Only a report with no findings on any surface qualifies the release. */
export async function runReleaseSmoke(plan: SmokePlan, transport: SmokeTransport): Promise<SmokeReport> {
  const findings: SmokeFinding[] = [];
  const { identities, observations } = await observeIdentityProbes(plan.origins, plan.guestPath, transport);
  let asset: string | undefined;
  for (const [probe, observed] of observations) {
    evaluate(probe, observed, findings);
    if (probe.surface === "site" && observed !== undefined) asset = fingerprintedAsset.exec(observed.body)?.[1];
  }
  if (asset === undefined)
    findings.push({ category: "asset", surface: "site", method: "GET", path: APP_ROUTES.home });
  for (const probe of isolationProbes(plan, asset)) {
    evaluate(probe, await transport(probe.method ?? "GET", probeUrl(plan.origins, probe)), findings);
  }
  deploymentFindings(plan, identities, findings);
  return { candidate: plan.candidate, qualified: findings.length === 0, identities, findings };
}
