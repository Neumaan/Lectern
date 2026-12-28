import { generateInternalOpenApiDocument } from "@acme/api-contract";
import {
  httpOriginSchema,
  limitsFor,
  parseLimitsEnv,
  stagingAddresses,
  stagingBaseDomainSchema,
} from "@acme/config";
import type { HttpBudget } from "@acme/http";
import { appendFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import { EVENT_STATE_PATH, EVENT_STREAM_PATH } from "../../apps/api/src/event-stream-routes.ts";
import { evaluateReleaseGate, migrationResults } from "./gate.ts";
import { createGitHubClient } from "./github.ts";
import { parseReleasePredecessor, writeReleasePredecessor, type ReleasePredecessor } from "./predecessor.ts";
import {
  createHttpTransport,
  describeSmokeFinding,
  observeReleaseIdentities,
  runReleaseSmoke,
  type SmokePlan,
} from "./smoke.ts";

const surfaceSettings = {
  RELEASE_CANDIDATE: z.string(),
  RELEASE_API_ORIGIN: httpOriginSchema,
  RELEASE_SITE_ORIGIN: httpOriginSchema,
  RELEASE_GUEST_ORIGIN: httpOriginSchema,
  RELEASE_WORKSPACE_ORIGIN: httpOriginSchema,
  RELEASE_GUEST_PATH: z.string().regex(/^\/[^/]+\/[^/]+$/u),
  RELEASE_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000),
  GITHUB_STEP_SUMMARY: z.string().min(1).optional(),
  GITHUB_OUTPUT: z.string().min(1).optional(),
};
const gateSettings = z.object({
  ...surfaceSettings,
  RELEASE_BRANCH: z.string().min(1),
  RELEASE_REQUIRED_CHECKS: z.string().transform((names) =>
    names
      .split("\n")
      .map((name) => name.trim())
      .filter((name) => name !== ""),
  ),
  RELEASE_PREDECESSOR_FILE: z.string().min(1),
  MIGRATION_RESULT: z.enum(migrationResults),
  GITHUB_EVENT_NAME: z.string().min(1),
  GITHUB_REPOSITORY: z.string().regex(/^[\w.-]+\/[\w.-]+$/u),
  GITHUB_API_URL: httpOriginSchema,
  GITHUB_TOKEN: z.string().min(1),
  STAGING_BASE_DOMAIN: stagingBaseDomainSchema.optional(),
  RELEASE_PREDECESSOR: z.string().min(1).optional(),
});
const smokeSettings = z.object({ ...surfaceSettings, RELEASE_SMOKE_REPORT: z.string().min(1) });

type Settings = z.infer<typeof smokeSettings> | z.infer<typeof gateSettings>;

function origins(settings: Settings): SmokePlan["origins"] {
  return {
    api: settings.RELEASE_API_ORIGIN,
    site: settings.RELEASE_SITE_ORIGIN,
    guest: settings.RELEASE_GUEST_ORIGIN,
    workspace: settings.RELEASE_WORKSPACE_ORIGIN,
  };
}

async function publish(settings: Settings, summary: string, outputs: Record<string, string> = {}) {
  process.stdout.write(`${summary}\n`);
  if (settings.GITHUB_STEP_SUMMARY !== undefined) await appendFile(settings.GITHUB_STEP_SUMMARY, `${summary}\n`);
  const lines = Object.entries(outputs).map(([name, value]) => `${name}=${value}\n`);
  if (settings.GITHUB_OUTPUT !== undefined && lines.length > 0)
    await appendFile(settings.GITHUB_OUTPUT, lines.join(""));
}

function checkStagingOrigins(settings: z.infer<typeof gateSettings>) {
  if (settings.STAGING_BASE_DOMAIN !== undefined) {
    const stages = stagingAddresses(settings.STAGING_BASE_DOMAIN).origins;
    if (
      !Object.entries(origins(settings)).every(([surface, origin]) =>
        Object.entries(stages).some(([key, value]) => key === surface && value === origin),
      )
    ) {
      throw new Error("Release origins do not match the staging inventory.");
    }
  }
}

function requireUnchangedPredecessor(settings: z.infer<typeof gateSettings>, observed: ReleasePredecessor) {
  if (settings.RELEASE_PREDECESSOR === undefined) return;
  const initial = parseReleasePredecessor(JSON.parse(settings.RELEASE_PREDECESSOR));
  if (initial.candidate !== observed.candidate || initial.status !== observed.status) {
    throw new Error("The staging predecessor changed during migrations.");
  }
  if (initial.status === "available" && observed.status === "available" && initial.release !== observed.release) {
    throw new Error("The staging predecessor changed during migrations.");
  }
}

async function gate(settings: z.infer<typeof gateSettings>, http: HttpBudget, clock: () => Date) {
  checkStagingOrigins(settings);
  const transport = createHttpTransport({ deadlineMs: settings.RELEASE_REQUEST_TIMEOUT_MS });
  const github = createGitHubClient({
    apiOrigin: settings.GITHUB_API_URL,
    repository: settings.GITHUB_REPOSITORY,
    token: settings.GITHUB_TOKEN,
    http,
  });
  const request = {
    candidate: settings.RELEASE_CANDIDATE,
    trigger: settings.GITHUB_EVENT_NAME,
    branch: settings.RELEASE_BRANCH,
    requiredChecks: settings.RELEASE_REQUIRED_CHECKS,
    migration: settings.MIGRATION_RESULT,
    deployed: await observeReleaseIdentities(origins(settings), settings.RELEASE_GUEST_PATH, transport),
  };
  const decision = await evaluateReleaseGate(request, { github, clock });
  const heading = `Release gate: ${decision.verdict} for ${settings.RELEASE_CANDIDATE}.`;
  const summary = [heading, ...decision.refusals.map((refusal) => `- ${refusal.message}`)].join("\n");
  if (decision.verdict === "refused") {
    await publish(settings, summary, { verdict: decision.verdict });
    return 1;
  }
  requireUnchangedPredecessor(settings, decision.predecessor);
  await writeReleasePredecessor(settings.RELEASE_PREDECESSOR_FILE, decision.predecessor);
  const predecessor = JSON.stringify(decision.predecessor);
  await publish(settings, `${summary}\nPredecessor: ${predecessor}`, { verdict: decision.verdict, predecessor });
  return 0;
}

const operationPathsSchema = z.record(
  z.string(),
  z.object({ get: z.unknown().optional(), post: z.unknown().optional() }),
);

/** Operator routes from the internal contract and the local event harness. No hosted deployment serves them. */
export async function adminRoutes(): Promise<SmokePlan["adminRoutes"]> {
  const paths = operationPathsSchema.parse((await generateInternalOpenApiDocument()).paths);
  const contract = Object.entries(paths)
    .filter(([path]) => path.startsWith("/internal/"))
    .flatMap(([path, item]) => [
      ...(item.get === undefined ? [] : [{ method: "GET", path } as const]),
      ...(item.post === undefined ? [] : [{ method: "POST", path } as const]),
    ]);
  return [...contract, { method: "GET", path: EVENT_STREAM_PATH }, { method: "GET", path: EVENT_STATE_PATH }];
}

async function smoke(settings: z.infer<typeof smokeSettings>) {
  const plan = {
    candidate: settings.RELEASE_CANDIDATE,
    origins: origins(settings),
    guestPath: settings.RELEASE_GUEST_PATH,
    adminRoutes: await adminRoutes(),
  };
  const report = await runReleaseSmoke(
    plan,
    createHttpTransport({ deadlineMs: settings.RELEASE_REQUEST_TIMEOUT_MS }),
  );
  await writeFile(settings.RELEASE_SMOKE_REPORT, `${JSON.stringify(report, null, 2)}\n`);
  const findings = report.findings.map((finding) => `- ${finding.category}: ${describeSmokeFinding(finding)}`);
  const verdict = report.qualified ? "qualified" : "not qualified";
  await publish(settings, [`Release smoke: ${verdict} for ${report.candidate}.`, ...findings].join("\n"), {
    qualified: String(report.qualified),
    report: JSON.stringify(report),
  });
  return report.qualified ? 0 : 1;
}

function parse<T>(schema: z.ZodType<T>, env: NodeJS.ProcessEnv): T | string {
  const parsed = schema.safeParse(env);
  if (parsed.success) return parsed.data;
  const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))];
  return `Invalid release settings: ${fields.join(", ")}.\n`;
}

function settingsFor(command: "gate", env: NodeJS.ProcessEnv): z.infer<typeof gateSettings> | string;
function settingsFor(command: "smoke", env: NodeJS.ProcessEnv): z.infer<typeof smokeSettings> | string;
function settingsFor(command: "gate" | "smoke", env: NodeJS.ProcessEnv) {
  return command === "gate" ? parse(gateSettings, env) : parse(smokeSettings, env);
}

/**
 * The process HTTP budget the GitHub reads use, from `HTTP_*` like every other process. `RELEASE_REQUEST_TIMEOUT_MS`
 * bounds only the single-attempt probes of our own surfaces.
 */
function httpBudget(env: NodeJS.ProcessEnv): HttpBudget | string {
  try {
    return limitsFor("http", parseLimitsEnv(env));
  } catch (error) {
    return `Invalid release settings: ${error instanceof Error ? error.message : "HTTP limits"}\n`;
  }
}

async function step(command: "gate" | "smoke", env: NodeJS.ProcessEnv, clock: () => Date) {
  if (command === "gate") {
    const settings = settingsFor(command, env);
    const http = httpBudget(env);
    if (typeof settings === "string") return settings;
    return typeof http === "string" ? http : gate(settings, http, clock);
  }
  const settings = settingsFor(command, env);
  return typeof settings === "string" ? settings : smoke(settings);
}

/** Runs one release step. Returns 0 to continue, 1 when the release must stop and 2 for unusable input. */
export async function runRelease(
  command: string | undefined,
  env: NodeJS.ProcessEnv,
  clock: () => Date = () => new Date(),
  writeError: (text: string) => unknown = (text) => process.stderr.write(text),
): Promise<number> {
  if (command !== "gate" && command !== "smoke") {
    writeError("Use gate or smoke.\n");
    return 2;
  }
  try {
    const outcome = await step(command, env, clock);
    if (typeof outcome === "number") return outcome;
    writeError(outcome);
    return 2;
  } catch (error) {
    writeError(`Release ${command} stopped: ${error instanceof Error ? error.message : "unknown failure"}\n`);
    return 1;
  }
}

if (import.meta.main) process.exitCode = await runRelease(process.argv[2], process.env);
