import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import {
  APP_ROUTES,
  cacheControl,
  parseOutboundEnv,
  parseStagingInventory,
  publishedSettingsEnvelopeSchema,
  releaseIdentityHeader,
  releaseIdentitySchema,
} from "@acme/config";
import { createPgMigrationExecutor, parseDatabaseEnv } from "@acme/db";
import { z } from "zod";
import { loadSettingsBucketEnv } from "../../apps/api/src/env.ts";
import { runPublicSettingsInit } from "../../apps/api/src/initialize-public-settings.ts";
import { createR2CopyStorage } from "../../apps/api/src/public-copy-storage.ts";
import { runDatabaseCli } from "../db/cli.ts";
import { adminRoutes } from "./cli.ts";
import { createCloudflareRelease, createRenderRelease } from "./live-providers.ts";
import { parseReleasePredecessor } from "./predecessor.ts";
import { parseRollbackEvidence } from "./rollback-evidence.ts";
import { createLoggedRollbackExecutor } from "./rollback-executor.ts";
import { versionStateSchema } from "./rollback.ts";
import {
  createHttpTransport,
  runReleaseSmoke,
  type SmokePlan,
  type SmokeReport,
  type SmokeTransport,
} from "./smoke.ts";

const renderSchema = z.object({
  RENDER_API_KEY: z.string().min(1),
  RENDER_SERVICE_ID: z.string().regex(/^srv-[a-z0-9]+$/u),
});

const schema = renderSchema.extend({
  APP_ENVIRONMENT: z.literal("staging"),
  RELEASE_CANDIDATE: releaseIdentitySchema,
  RELEASE_GUEST_PATH: z.string().regex(/^\/[a-z0-9_-]+\/[a-z0-9_-]+$/u),
  RELEASE_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000),
  RELEASE_EVIDENCE_DIRECTORY: z.string().min(1),
  RELEASE_PREDECESSOR: z.string().min(1),
  RELEASE_REHEARSE_ROLLBACK: z.enum(["true", "false"]).default("false"),
  CLOUDFLARE_ACCOUNT_ID: z.string().regex(/^[a-f0-9]{32}$/u),
  CLOUDFLARE_API_TOKEN: z.string().min(1),
});
const activationTimeoutMs = 600_000;
const versionsTimeoutMs = 30_000;
const smokeTimeoutMs = 90_000;

function settings(env: NodeJS.ProcessEnv) {
  const inventory = parseStagingInventory(env);
  const dbEnv = { ...env, ...inventory.targets.migration.env };
  const r2Env = { ...env, ...inventory.targets.objects.env };
  return { inventory, dbEnv, r2Env };
}

export function createVersionReader(env: NodeJS.ProcessEnv) {
  const { dbEnv, r2Env } = settings(env);
  const database = parseDatabaseEnv(dbEnv, "production");
  const { providers, http } = parseOutboundEnv(env, ["r2"]);
  const binding = loadSettingsBucketEnv(r2Env, true);
  if (binding === undefined) throw new Error("The staging settings bucket is required.");
  const store = createR2CopyStorage({ binding, ...providers.r2, http });
  return async (signal: AbortSignal) => {
    signal.throwIfAborted();
    const db = createPgMigrationExecutor(database);
    try {
      const applied = await db.query<{ name: string }>("SELECT name FROM app.schema_migrations ORDER BY name");
      signal.throwIfAborted();
      const copy = await store.get();
      signal.throwIfAborted();
      if (copy === undefined) throw new Error("Staging settings copy is missing.");
      const envelope = publishedSettingsEnvelopeSchema.parse(JSON.parse(copy.body));
      return versionStateSchema.parse({
        appliedMigrations: applied.map(({ name }) => name),
        settingsVersion: envelope.settingsVersion,
      });
    } finally {
      await db.close();
    }
  };
}

/** Alters one smoke observation only when that response actually came from the candidate site. */
export function rehearsalFault(plan: SmokePlan, transport: SmokeTransport): SmokeTransport {
  return async (method, url) => {
    const result = await transport(method, url);
    if (
      result === undefined ||
      method !== "GET" ||
      url.origin !== plan.origins.site ||
      url.pathname !== APP_ROUTES.home
    )
      return result;
    if (result.headers.get(releaseIdentityHeader) !== plan.candidate) return result;
    const headers = new Headers(result.headers);
    headers.set("cache-control", cacheControl.noStore);
    return { ...result, headers };
  };
}

function renderProvider(env: NodeJS.ProcessEnv) {
  const input = renderSchema.parse(env);
  const { providers } = parseOutboundEnv(env, ["render"]);
  return createRenderRelease({
    origin: providers.render.apiBaseUrl,
    token: input.RENDER_API_KEY,
    serviceId: input.RENDER_SERVICE_ID,
    deadlineMs: providers.render.deadlineMs,
  });
}

function providersFor(env: NodeJS.ProcessEnv, input: z.infer<typeof schema>) {
  const { providers } = parseOutboundEnv(env, ["cloudflare"]);
  return {
    cloudflare: createCloudflareRelease({
      origin: providers.cloudflare.apiBaseUrl,
      token: input.CLOUDFLARE_API_TOKEN,
      accountId: input.CLOUDFLARE_ACCOUNT_ID,
      deadlineMs: providers.cloudflare.deadlineMs,
    }),
    render: renderProvider(env),
  };
}

async function createOperator(env: NodeJS.ProcessEnv) {
  const input = schema.parse(env);
  const predecessor = parseReleasePredecessor(JSON.parse(input.RELEASE_PREDECESSOR));
  if (predecessor.candidate !== input.RELEASE_CANDIDATE)
    throw new Error("Predecessor record belongs to a different release.");
  const { inventory } = settings(env);
  const plan = {
    candidate: input.RELEASE_CANDIDATE,
    origins: inventory.origins,
    guestPath: input.RELEASE_GUEST_PATH,
    adminRoutes: await adminRoutes(),
  };
  const providers = providersFor(env, input);
  const readVersions = createVersionReader(env);
  const smoke = (release: string, signal: AbortSignal, fault = false) => {
    const transport = createHttpTransport({ deadlineMs: input.RELEASE_REQUEST_TIMEOUT_MS, signal });
    return runReleaseSmoke({ ...plan, candidate: release }, fault ? rehearsalFault(plan, transport) : transport);
  };
  const executor = createLoggedRollbackExecutor({
    adapters: { ...providers, readVersions, smoke: ({ release, signal }) => smoke(release, signal) },
    policy: { activationTimeoutMs, activationAttempts: 1, smokeTimeoutMs, versionsTimeoutMs },
    evidenceDirectory: input.RELEASE_EVIDENCE_DIRECTORY,
    clock: () => new Date(),
    runId: randomUUID,
  });
  return {
    rehearsal: input.RELEASE_REHEARSE_ROLLBACK === "true",
    predecessor,
    providers,
    readVersions,
    executor,
    smoke,
    candidate: plan.candidate,
    write: (line: string) => process.stdout.write(line),
  };
}

type Operator = {
  candidate: string;
  predecessor: ReturnType<typeof parseReleasePredecessor>;
  providers: {
    cloudflare: Pick<ReturnType<typeof createCloudflareRelease>, "activeId">;
    render: Pick<ReturnType<typeof createRenderRelease>, "activeId">;
  };
  readVersions: ReturnType<typeof createVersionReader>;
  executor: Pick<ReturnType<typeof createLoggedRollbackExecutor>, "recover" | "redeploy">;
  smoke: (release: string, signal: AbortSignal, fault?: boolean) => Promise<SmokeReport>;
  write: (line: string) => void;
};
const probeSignal = () => AbortSignal.timeout(smokeTimeoutMs);

async function smokeAfterRelease(operator: Operator, observed?: SmokeReport) {
  const { candidate, providers, readVersions } = operator;
  const report = observed ?? (await operator.smoke(candidate, probeSignal()));
  if (!report.qualified) throw new Error("Final release smoke did not qualify.");
  const signal = probeSignal();
  const [api, site, workspace, versions] = await Promise.all([
    providers.render.activeId(candidate, signal),
    providers.cloudflare.activeId("site", candidate, signal),
    providers.cloudflare.activeId("workspace", candidate, signal),
    readVersions(AbortSignal.timeout(versionsTimeoutMs)),
  ]);
  operator.write(
    `${JSON.stringify({ candidate, deploymentIds: { api, site, workspace }, versions, smoke: { recordedAt: new Date().toISOString(), report } })}\n`,
  );
}

export async function recoverStagingRelease(operator: Operator, snapshot: string | undefined, rehearsal: boolean) {
  const { executor, predecessor, candidate } = operator;
  const report = await operator.smoke(candidate, probeSignal());
  if (report.qualified && !rehearsal) return smokeAfterRelease(operator, report);
  const before: unknown = snapshot === undefined ? undefined : JSON.parse(await readFile(snapshot, "utf8"));
  const failed = report.qualified && rehearsal ? await operator.smoke(candidate, probeSignal(), true) : report;
  const recovery = await executor.recover({
    environment: "staging",
    candidate,
    predecessor,
    before,
    smoke: failed,
  });
  operator.write(`${JSON.stringify(recovery)}\n`);
  if (
    !report.qualified ||
    recovery.decision.action !== "stop" ||
    recovery.decision.reason !== "candidate-reverted"
  ) {
    throw new Error("Release stopped after recovery evaluation.");
  }
  await redeploy(operator);
}

async function redeploy(operator: Operator) {
  const result = await operator.executor.redeploy({ environment: "staging", candidate: operator.candidate });
  operator.write(`${JSON.stringify(result)}\n`);
  if (result.result !== "redeployed") throw new Error("Retained candidate redeployment failed.");
  await smokeAfterRelease(operator);
}

async function migrate(env: NodeJS.ProcessEnv) {
  const { dbEnv, r2Env } = settings(env);
  await runDatabaseCli(["migrate"], { env: dbEnv });
  await runDatabaseCli(["runtime-role"], { env: dbEnv });
  const initialize = z.enum(["true", "false"]).default("false").parse(env["RELEASE_INITIALIZE_SETTINGS"]);
  if (initialize === "true" && (await runPublicSettingsInit(r2Env)) !== 0) {
    throw new Error("Staging settings initialization failed.");
  }
}

async function redeployFrom(operator: Operator, file: string) {
  const recovery = parseRollbackEvidence(JSON.parse(await readFile(file, "utf8")));
  if (
    recovery.kind !== "rollback" ||
    recovery.environment !== "staging" ||
    recovery.candidate !== operator.candidate ||
    recovery.result !== "candidate-reverted"
  ) {
    throw new Error("A successful rollback record for this staging candidate is required.");
  }
  await redeploy(operator);
}

/** Runs one operator command. Every refusal throws; the CLI turns it into one sanitized line and exit code 1. */
export async function runStagingOperation(
  command: string | undefined,
  file: string | undefined,
  env: NodeJS.ProcessEnv,
) {
  z.literal("staging").parse(env["APP_ENVIRONMENT"]);
  if (command === "migrate") return migrate(env);
  if (command === "snapshot" && file !== undefined) {
    const result = await createVersionReader(env)(AbortSignal.timeout(versionsTimeoutMs));
    await writeFile(file, `${JSON.stringify(result)}\n`, { flag: "wx", mode: 0o600 });
    return;
  }
  if (command === "render") {
    const candidate = releaseIdentitySchema.parse(env["RELEASE_CANDIDATE"]);
    const id = await renderProvider(env).deploy(candidate, AbortSignal.timeout(activationTimeoutMs));
    process.stdout.write(`${JSON.stringify({ candidate, deploymentId: id })}\n`);
    return;
  }
  const operator = await createOperator(env);
  if (command === "recover") await recoverStagingRelease(operator, file, operator.rehearsal);
  else if (command === "redeploy" && file !== undefined) await redeployFrom(operator, file);
  else throw new Error("Use migrate, snapshot, render, recover or redeploy.");
}

if (import.meta.main) {
  try {
    await runStagingOperation(process.argv[2], process.argv[3], process.env);
  } catch {
    process.stderr.write(
      "Staging release operation stopped. Check the stage inventory, provider health and sanitized step evidence.\n",
    );
    process.exitCode = 1;
  }
}
