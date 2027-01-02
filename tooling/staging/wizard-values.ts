import { parseStagingInventory } from "@acme/config";
import { unavailableGuestPath } from "../release/settings.ts";
import { readOperatorEnv } from "./secret-sync.ts";

const usage = "Usage: node tooling/staging/wizard-values.ts variables | check <NAME>\n";

/** The names a parser refuses, from the "Fields:" list that ends its message. Values never appear there. */
function refusedFields(parse: () => unknown): string[] {
  try {
    parse();
    return [];
  } catch (error) {
    const fields = error instanceof Error ? /Fields: (.+)$/u.exec(error.message)?.[1] : undefined;
    if (fields === undefined) throw error;
    return fields.split(", ");
  }
}

const refused = (env: NodeJS.ProcessEnv) => [
  ...refusedFields(() => parseStagingInventory(env)),
  ...refusedFields(() => readOperatorEnv(env)),
];

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (value === undefined || refused(env).includes(name))
    throw new Error(`Invalid staging inventory. Fields: ${name}`);
  return value;
}

/** The nonsecret repository variables that `.github/workflows/release.yml` reads, from the saved inventory. */
export function releaseVariables(env: NodeJS.ProcessEnv): Record<string, string> {
  const { origins } = parseStagingInventory(env);
  const input = (name: string) => required(env, name);
  return {
    RELEASE_REQUIRED_CHECKS: "Required checks",
    STAGING_BASE_DOMAIN: input("STAGING_BASE_DOMAIN"),
    RELEASE_API_ORIGIN: origins.api,
    RELEASE_SITE_ORIGIN: origins.site,
    RELEASE_GUEST_ORIGIN: origins.guest,
    RELEASE_WORKSPACE_ORIGIN: origins.workspace,
    RELEASE_GUEST_PATH: unavailableGuestPath,
    RELEASE_REQUEST_TIMEOUT_MS: "10000",
    CLOUDFLARE_ACCOUNT_ID: input("CLOUDFLARE_ACCOUNT_ID"),
    NEON_STAGING_HOST: input("NEON_STAGING_HOST"),
    NEON_STAGING_DATABASE: input("NEON_STAGING_DATABASE"),
    CLERK_STAGING_ISSUER: input("CLERK_STAGING_ISSUER"),
    CLERK_STAGING_PUBLISHABLE_KEY: input("CLERK_STAGING_PUBLISHABLE_KEY"),
    RENDER_SERVICE_ID: input("RENDER_SERVICE_ID"),
  };
}

/** `variables` prints NAME=value lines. `check NAME` exits 1 when the value of NAME in `env` is not usable. */
export function runWizardValues([command, name]: readonly string[], env: NodeJS.ProcessEnv): number {
  if (command === "variables") {
    for (const [key, value] of Object.entries(releaseVariables(env))) process.stdout.write(`${key}=${value}\n`);
    return 0;
  }
  if (command === "check" && name !== undefined) return refused(env).includes(name) ? 1 : 0;
  process.stderr.write(usage);
  return 2;
}

if (import.meta.main) process.exitCode = runWizardValues(process.argv.slice(2), process.env);
