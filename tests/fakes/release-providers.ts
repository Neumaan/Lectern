import { APP_ROUTES } from "@acme/config";
import type { DeployTarget, VersionState } from "../../tooling/release/rollback.ts";
import { releaseSurfaces, type SmokeFinding, type SmokeReport } from "../../tooling/release/smoke.ts";

// The shape of `ReleaseAdapters` in tooling/release/rollback-steps.ts. Tests pass the fake to the real steps, so
// typecheck fails if the two drift apart.
type FakeProvider = {
  activate(request: { target: DeployTarget; release: string; signal: AbortSignal }): Promise<void>;
};
type FakeAdapters = {
  readonly cloudflare: FakeProvider;
  readonly render: FakeProvider;
  smoke(request: { release: string; signal: AbortSignal }): Promise<unknown>;
  readVersions(signal: AbortSignal): Promise<unknown>;
};

type Step = DeployTarget | "smoke" | "versions";
type Fault = "error" | "hang" | "malformed";

export type FakeReleaseOptions = {
  /** Releases each target can serve again, as Workers versions and Render deploys stay available after a rollback. */
  readonly retained: Readonly<Record<DeployTarget, readonly string[]>>;
  readonly active: Readonly<Record<DeployTarget, string>>;
  readonly versions: VersionState;
  /** A release listed here fails smoke with an `isolation` finding while it serves any hostname. */
  readonly regressedRevisions: readonly string[];
};

type World = {
  readonly options: FakeReleaseOptions;
  readonly active: Record<DeployTarget, string>;
  readonly faults: Partial<Record<Step, Fault[]>>;
  readonly calls: string[];
  readonly state: { versions: VersionState; providerOutage: boolean };
};

const hostedBy = { cloudflare: ["site", "workspace"], render: ["api"] } as const;

// The site Worker answers on both the site and guest hostnames.
const served = ({ active }: World) => ({
  api: active.api,
  site: active.site,
  guest: active.site,
  workspace: active.workspace,
});

// Runs `normal` unless a fault is queued for `step`. Faults carry a secret-looking message the evidence must drop.
function scripted(world: World, step: Step, malformed: unknown, normal: () => unknown): Promise<unknown> {
  const fault = world.faults[step]?.shift();
  if (fault === "hang") return new Promise<never>(() => undefined);
  if (fault === "error") return Promise.reject(new Error(`${step} unavailable token=secret-value`));
  if (fault === "malformed") return Promise.resolve(malformed);
  try {
    return Promise.resolve(normal());
  } catch (error) {
    return Promise.reject(error);
  }
}

function provider(world: World, name: keyof typeof hostedBy): FakeProvider {
  return {
    async activate({ target, release }) {
      world.calls.push(`${name} activate ${target} ${release}`);
      await scripted(world, target, undefined, () => {
        const hosted: readonly DeployTarget[] = hostedBy[name];
        if (!hosted.includes(target) || !world.options.retained[target].includes(release)) {
          throw new Error("deployment not found");
        }
        world.active[target] = release;
      });
    },
  };
}

const home = { method: "GET", path: APP_ROUTES.home } as const;

// The findings ticket 14's smoke would report for `release`: an outage answers nothing, a regressed release lets
// the guest host serve the home page, and a surface still serving another release fails its identity check.
function smokeReport(world: World, release: string): SmokeReport {
  const identities = served(world);
  if (world.state.providerOutage) {
    const findings: SmokeFinding[] = [{ category: "unreachable", surface: "site", ...home }];
    return { candidate: release, qualified: false, identities, findings };
  }
  const findings: SmokeFinding[] = [];
  if (Object.values(identities).some((revision) => world.options.regressedRevisions.includes(revision))) {
    findings.push({ category: "isolation", surface: "guest", ...home, expected: 404, observed: 200 });
  }
  for (const surface of releaseSurfaces) {
    const observed = identities[surface];
    if (observed !== release) findings.push({ category: "identity", surface, expected: release, observed });
  }
  return { candidate: release, qualified: findings.length === 0, identities, findings };
}

function adaptersFor(world: World): FakeAdapters {
  return {
    cloudflare: provider(world, "cloudflare"),
    render: provider(world, "render"),
    smoke({ release }) {
      world.calls.push(`smoke ${release}`);
      return scripted(world, "smoke", { qualified: "yes" }, () => smokeReport(world, release));
    },
    readVersions() {
      world.calls.push("versions");
      const malformed = { settingsVersion: String(world.state.versions.settingsVersion) };
      return scripted(world, "versions", malformed, () => world.state.versions);
    },
  };
}

/** Cloudflare, Render, smoke and the version reader as the rollback executor sees them, with scripted faults. */
export function createFakeReleaseProviders(options: FakeReleaseOptions) {
  const world: World = {
    options,
    active: { ...options.active },
    faults: {},
    calls: [],
    state: { versions: options.versions, providerOutage: false },
  };
  return {
    adapters: adaptersFor(world),
    calls: world.calls,
    state: world.state,
    served: () => served(world),
    /** Queues faults for the next calls of one step. */
    fail(step: Step, ...next: Fault[]) {
      world.faults[step] = [...(world.faults[step] ?? []), ...next];
    },
  };
}
