import { parseKeepAwakeEnv, parseSiteWorkerBindings, type EnvRecord } from "@acme/config";
import { createLogger } from "@acme/logger";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { loadApiStartup } from "../../apps/api/src/api-startup.ts";
import { loadWorkspaceWorkerEnv } from "../../apps/web/worker.ts";
import { deployArguments } from "../staging/definitions.ts";
import { build, inventory, parseJsonc, targetEnv, workerDeploy } from "../staging/staging-fixture.ts";

const checkout = fileURLToPath(new URL("../../", import.meta.url));
const read = (path: string) => readFileSync(join(checkout, path), "utf8");
const silentLogger = createLogger({ write: () => undefined });

type Variables = Readonly<Record<string, string>>;

/**
 * A committed deploy definition and the env loader its app runs at startup. `declared` is every variable the
 * definition sets or prompts for, `deployed` what the deploy adds as flags, and `platform` what the host sets itself.
 */
type Definition = {
  path: string;
  declared: () => Variables;
  deployed: Variables;
  platform: Variables;
  load: (env: EnvRecord) => unknown;
};

/** The Blueprint's constants, and a synthetic value for each `sync: false` variable that Render prompts for. */
function blueprintVariables(): Variables {
  const synced = targetEnv("api");
  const entries = [...read("render.yaml").matchAll(/- key: (\w+)\n\s+(value|sync): (.+)/gu)].map(
    ([, key = "", kind, value = ""]): [string, string] => {
      if (kind === "value") return [key, value.startsWith('"') ? String(JSON.parse(value)) : value];
      const prompted = synced[key];
      assert.ok(prompted !== undefined, `render.yaml prompts for ${key}, which no staging API target supplies.`);
      return [key, prompted];
    },
  );
  return Object.fromEntries(entries);
}

function wranglerVariables(path: string): () => Variables {
  return () => {
    const definition = parseJsonc(read(path));
    assert.ok(typeof definition === "object" && definition !== null, `${path} is not a JSON object.`);
    const vars: unknown = Reflect.get(definition, "vars") ?? {};
    assert.ok(typeof vars === "object" && vars !== null, `${path} vars is not an object.`);
    return Object.fromEntries(Object.entries(vars).map(([name, value]) => [name, String(value)]));
  };
}

/** The `--var NAME:value` flags a Worker deploy adds. */
function deployVariables(app: "site" | "workspace" | "keepAwake"): Variables {
  const flags = deployArguments(inventory, app, workerDeploy, () => true);
  const pairs = flags.flatMap((flag, index) => (flags[index - 1] === "--var" ? [flag] : []));
  return Object.fromEntries(
    pairs.map((pair) => [pair.slice(0, pair.indexOf(":")), pair.slice(pair.indexOf(":") + 1)]),
  );
}

const definitions: readonly Definition[] = [
  {
    path: "render.yaml",
    declared: blueprintVariables,
    deployed: {},
    // Render sets the port and the deployed commit on every web service.
    platform: { PORT: "10000", RENDER_GIT_COMMIT: build },
    // `loadApiEnv` reads the process settings; the startup also reads the settings bucket and outbound budgets.
    load: (env) => loadApiStartup(env, silentLogger),
  },
  {
    path: "apps/site/wrangler.jsonc",
    declared: wranglerVariables("apps/site/wrangler.jsonc"),
    deployed: deployVariables("site"),
    platform: {},
    load: parseSiteWorkerBindings,
  },
  {
    path: "apps/web/wrangler.jsonc",
    declared: wranglerVariables("apps/web/wrangler.jsonc"),
    deployed: deployVariables("workspace"),
    platform: {},
    load: loadWorkspaceWorkerEnv,
  },
  {
    path: "apps/site/src/keep-awake/wrangler.jsonc",
    declared: wranglerVariables("apps/site/src/keep-awake/wrangler.jsonc"),
    deployed: deployVariables("keepAwake"),
    platform: {},
    load: parseKeepAwakeEnv,
  },
];

/** Runs a loader on `env` and returns each variable it read. Enumerating `env` would hide which names it accepts. */
function variablesRead(load: Definition["load"], env: Variables) {
  const names = new Set<string>();
  const recorded = new Proxy(env, {
    get(target, name): string | undefined {
      if (typeof name !== "string") return undefined;
      names.add(name);
      return target[name];
    },
    ownKeys() {
      throw new Error("The loader enumerates its env, so the test cannot tell which names it accepts.");
    },
  });
  load(recorded);
  return names;
}

function wranglerFiles(directory: string): string[] {
  return readdirSync(join(checkout, directory), { withFileTypes: true }).flatMap((entry) => {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) return ["node_modules", "dist"].includes(entry.name) ? [] : wranglerFiles(path);
    return entry.name === "wrangler.jsonc" ? [path] : [];
  });
}

test("commits render.yaml for the API and a wrangler.jsonc for each Cloudflare app, and checks every one", () => {
  for (const { path } of definitions) assert.ok(existsSync(join(checkout, path)), `${path} is missing.`);
  const cloudflareApps = readdirSync(join(checkout, "apps")).filter((app) => app !== "api");
  for (const app of cloudflareApps) {
    assert.ok(existsSync(join(checkout, "apps", app, "wrangler.jsonc")), `apps/${app} has no wrangler.jsonc.`);
  }
  const checked = definitions.map(({ path }) => path).filter((path) => path.endsWith("wrangler.jsonc"));
  assert.deepEqual(
    wranglerFiles("apps").sort(),
    [...checked].sort(),
    "A Worker definition has no env loader here.",
  );
});

test.each(definitions)(
  "$path declares only variables its env loader accepts, and every one it requires",
  (definition) => {
    const declared = { ...definition.declared(), ...definition.deployed };
    const env = { ...declared, ...definition.platform };
    // The loader throws on the first required variable that is missing or invalid.
    const accepted = variablesRead(definition.load, env);
    const ignored = Object.keys(declared).filter((name) => !accepted.has(name));
    assert.deepEqual(ignored, [], `${definition.path} declares variables its env loader never reads.`);
  },
);
