import type { DeploymentEnvironment } from "./deployment-settings.ts";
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
