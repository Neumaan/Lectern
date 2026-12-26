import type { DeployTarget, VersionState } from "../../tooling/release/rollback.ts";

// The shape of `ReleaseAdapters` in tooling/release/rollback-steps.ts. Tests pass the fake to the real steps, so
// typecheck fails if the two drift apart.
type FakeProvider = {
  activate(request: { target: DeployTarget; release: string; signal: AbortSignal }): Promise<void>;
};
type FakeAdapters = {
  readonly cloudflare: FakeProvider;
  readonly render: FakeProvider;
  smoke(signal: AbortSignal): Promise<unknown>;
  readVersions(signal: AbortSignal): Promise<unknown>;
};

type Step = DeployTarget | "smoke" | "versions";
type Fault = "error" | "hang" | "malformed";

export type FakeReleaseOptions = {
  /** Releases each target can serve again, as Workers versions and Render deploys stay available after a rollback. */
  readonly retained: Readonly<Record<DeployTarget, readonly string[]>>;
  readonly active: Readonly<Record<DeployTarget, string>>;
  readonly versions: VersionState;
  /** A release listed here fails smoke as a candidate regression while it serves any hostname. */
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

// The site Worker answers on both the site and share hostnames.
const served = ({ active }: World) => ({
  api: active.api,
  site: active.site,
  share: active.site,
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

function smokeOutcome(world: World) {
  const releases = new Set(Object.values(served(world)));
  if (world.state.providerOutage) return { result: "failed", attribution: "provider" } as const;
  if ([...releases].some((release) => world.options.regressedRevisions.includes(release))) {
    return { result: "failed", attribution: "candidate" } as const;
  }
  return releases.size === 1
    ? ({ result: "passed" } as const)
    : ({ result: "failed", attribution: "unknown" } as const);
}

function adaptersFor(world: World): FakeAdapters {
  return {
    cloudflare: provider(world, "cloudflare"),
    render: provider(world, "render"),
    smoke() {
      world.calls.push("smoke");
      return scripted(world, "smoke", { outcome: "ok" }, () => ({
        outcome: smokeOutcome(world),
        identities: served(world),
      }));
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
