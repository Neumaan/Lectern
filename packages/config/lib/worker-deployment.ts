import { z } from "zod";
import { httpOriginSchema, type DeploymentEnvironment } from "./deployment-settings.ts";
import { releaseIdentitySchema } from "./release.ts";
import { stagingDeclaration, type StagingDeclaration } from "./staging-inventory.ts";

export type WorkerApp = Exclude<keyof StagingDeclaration["workers"], "compatibilityDate">;

/**
 * A Worker's deploy name and runtime date in an environment. The staging declaration names each Worker for staging.
 * Until Phase 15 declares production, every other environment takes that name with its environment segment replaced
 * (D-041), so no two environments deploy to the same Worker.
 */
export function workerDeployment(app: WorkerApp, environment: DeploymentEnvironment) {
  const { workers, environment: declared } = stagingDeclaration;
  const name = workers[app].name
    .split("-")
    .map((segment) => (segment === declared ? environment : segment))
    .join("-");
  return { name, compatibilityDate: workers.compatibilityDate };
}

// A bare host with an optional port, as the Worker compares it with `URL.host`.
const hostSchema = z.string().refine((host) => host !== "" && URL.parse(`http://${host}`)?.host === host);

const siteWorkerBindingsSchema = z.object({
  PUBLIC_HOST: hostSchema,
  SHARE_HOST: hostSchema,
  API_ORIGIN: httpOriginSchema.optional(),
  STAGING: z.enum(["true", "false"]),
  // Empty for an unidentified local build.
  RELEASE: z.union([z.literal(""), releaseIdentitySchema]),
});

/** The site Worker's text bindings: its committed `vars`, or the deploy's `--var` flags. */
export function parseSiteWorkerBindings(env: Readonly<Record<string, unknown>>) {
  const result = siteWorkerBindingsSchema.safeParse(env);
  if (!result.success) {
    throw new Error(
      `Invalid site Worker bindings: ${result.error.issues.map(({ path }) => path.join(".")).join(", ")}.`,
    );
  }
  const { PUBLIC_HOST, SHARE_HOST, API_ORIGIN, STAGING, RELEASE } = result.data;
  if (PUBLIC_HOST === SHARE_HOST)
    throw new Error("Invalid site Worker bindings: SHARE_HOST must differ from PUBLIC_HOST.");
  return {
    publicHost: PUBLIC_HOST,
    shareHost: SHARE_HOST,
    apiOrigin: API_ORIGIN,
    staging: STAGING === "true",
    release: RELEASE === "" ? undefined : RELEASE,
  };
}
