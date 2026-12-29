import {
  parseOutboundEnv,
  parseStagingInventory,
  stagingApiDerivedVariables,
  stagingDeclaration,
  type StagingDeclaration,
  type StagingInventory,
  type TargetName,
  zodFieldList,
} from "@acme/config";
import { z } from "zod";
import { renderVariables } from "./definitions.ts";
import {
  createInfisicalSource,
  createRenderEnv,
  ProviderFailure,
  type SecretMetadata,
} from "./secret-providers.ts";

type Source = {
  list(): Promise<SecretMetadata[]>;
  values(names: readonly string[]): Promise<Map<string, string>>;
};
type RenderService = { names(): Promise<string[]>; write(name: string, value: string): Promise<void> };

export type SyncInput = {
  declaration: StagingDeclaration;
  inventory: StagingInventory;
  source: Source;
  render: RenderService;
  apply: boolean;
  now: () => number;
};

/** Names only. A report never carries a secret value or an inventory value. */
export type SyncReport = {
  mode: "dry-run" | "apply";
  missing: Partial<Record<TargetName, string[]>>;
  /** `unknownAge` names declared secrets that Infisical lists without an update time, which are imported ones. */
  rotation: { basis: string; windowDays: number; stale: string[]; unknownAge: string[] };
  render: { sync: string[]; unexpected: string[]; written: string[] };
  failedStep?: string;
};

const dayMs = 86_400_000;
// Infisical publishes no rotation time. The report states the limit of the signal it uses.
const rotationBasis =
  "Age is Infisical's updatedAt, which changes on any edit to a secret, not only a new value. A recent date does not prove a rotation. Secrets in unknownAge are imported and have no update time; check them where they are defined.";

const sortedNames = (entries: readonly SecretMetadata[]) =>
  entries.map(({ name }) => name).sort((a, b) => a.localeCompare(b));

function rotationCheck(declaration: StagingDeclaration, metadata: readonly SecretMetadata[], nowMs: number) {
  const declared = new Set(Object.values(declaration.secrets).flat());
  const oldest = nowMs - declaration.rotationDays * dayMs;
  const checked = metadata.filter(({ name }) => declared.has(name));
  return {
    basis: rotationBasis,
    windowDays: declaration.rotationDays,
    stale: sortedNames(
      checked.filter(({ updatedAt }) => {
        if (updatedAt === undefined) return false;
        const updated = Date.parse(updatedAt);
        return Number.isNaN(updated) || updated < oldest;
      }),
    ),
    unknownAge: sortedNames(checked.filter(({ updatedAt }) => updatedAt === undefined)),
  };
}

function missingNames(inventory: StagingInventory, present: ReadonlySet<string>) {
  const missing: Partial<Record<TargetName, string[]>> = {};
  const names: readonly TargetName[] = ["api", "migration", "objects", "site", "workspace"];
  for (const name of names) {
    const target = inventory.targets[name];
    const absent = target.secrets.filter((secret) => !present.has(secret));
    // An optional owner input leaves its variable out of the inventory. The API still needs every derived one.
    if (name === "api") absent.push(...stagingApiDerivedVariables.filter((variable) => !(variable in target.env)));
    if (absent.length > 0) missing[name] = absent;
  }
  return missing;
}

async function writeRender(input: SyncInput, sync: readonly string[], report: SyncReport) {
  const secrets = await input.source.values(input.declaration.secrets.api);
  for (const name of sync) {
    const value = input.inventory.targets.api.env[name] ?? secrets.get(name);
    if (value === undefined) throw new ProviderFailure("infisical-read", "MissingValue");
    await input.render.write(name, value);
    report.render.written.push(name);
  }
}

/**
 * Compares Infisical with every staging target and the Render service, reports stale secrets, and in apply
 * mode sets each synced Render variable. Apply writes nothing while an API secret or owner input is missing.
 */
export async function syncStagingSecrets(input: SyncInput): Promise<SyncReport> {
  const { constants, synced } = renderVariables(input.declaration);
  const report: SyncReport = {
    mode: input.apply ? "apply" : "dry-run",
    missing: {},
    rotation: { basis: rotationBasis, windowDays: input.declaration.rotationDays, stale: [], unknownAge: [] },
    render: { sync: synced, unexpected: [], written: [] },
  };
  try {
    const metadata = await input.source.list();
    report.missing = missingNames(input.inventory, new Set(metadata.map(({ name }) => name)));
    report.rotation = rotationCheck(input.declaration, metadata, input.now());
    const known = new Set([...synced, ...constants.map(([name]) => name)]);
    report.render.unexpected = (await input.render.names()).filter((name) => !known.has(name));
    if (input.apply && report.missing.api === undefined) await writeRender(input, synced, report);
  } catch (error) {
    if (!(error instanceof ProviderFailure)) throw error;
    report.failedStep = error.step;
  }
  return report;
}

export const syncSucceeded = (report: SyncReport) =>
  report.failedStep === undefined &&
  Object.keys(report.missing).length === 0 &&
  report.rotation.stale.length === 0;

const operatorSchema = z.object({
  INFISICAL_CLIENT_ID: z.string().min(1),
  INFISICAL_CLIENT_SECRET: z.string().min(1),
  INFISICAL_PROJECT_ID: z.string().min(1),
  RENDER_API_KEY: z.string().min(1),
  RENDER_SERVICE_ID: z.string().regex(/^srv-[a-z0-9]+$/u),
});

/** Operator credentials for one sync run. Errors name fields only. */
export function readOperatorEnv(env: NodeJS.ProcessEnv) {
  const result = operatorSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid sync configuration. Fields: ${zodFieldList(result.error)}`);
  }
  return result.data;
}

const renderPageSize = 100;

/** The endpoints and budgets of the two providers the sync calls, each within the process HTTP budget. */
export function readSyncProviders(env: NodeJS.ProcessEnv) {
  // The sync targets staging, so the endpoints must be HTTPS whatever the operator shell says.
  const { http, providers } = parseOutboundEnv({ ...env, APP_ENVIRONMENT: stagingDeclaration.environment }, [
    "infisical",
    "render",
  ]);
  return { infisical: { ...providers.infisical, http }, render: { ...providers.render, http } };
}

async function main(argv: readonly string[]) {
  const declaration = stagingDeclaration;
  const operator = readOperatorEnv(process.env);
  const { infisical, render } = readSyncProviders(process.env);
  const report = await syncStagingSecrets({
    declaration,
    inventory: parseStagingInventory(process.env),
    source: createInfisicalSource({
      baseUrl: infisical.apiBaseUrl,
      clientId: operator.INFISICAL_CLIENT_ID,
      clientSecret: operator.INFISICAL_CLIENT_SECRET,
      projectId: operator.INFISICAL_PROJECT_ID,
      environment: declaration.infisical.environment,
      secretPath: declaration.infisical.secretPath,
      deadlineMs: infisical.deadlineMs,
      maxAttempts: infisical.maxAttempts,
      http: infisical.http,
    }),
    render: createRenderEnv({
      baseUrl: render.apiBaseUrl,
      apiKey: operator.RENDER_API_KEY,
      serviceId: operator.RENDER_SERVICE_ID,
      deadlineMs: render.deadlineMs,
      maxAttempts: render.maxAttempts,
      http: render.http,
      pageSize: renderPageSize,
    }),
    apply: argv.includes("--apply"),
    now: Date.now,
  });
  process.stdout.write(`${JSON.stringify(report)}\n`);
  return syncSucceeded(report) ? 0 : 1;
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
