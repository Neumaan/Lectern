import { releaseIdentitySchema } from "@acme/config";
import { z } from "zod";
import { deployTargets, summarizeSmoke, versionStateSchema, type DeployTarget } from "./rollback.ts";
import { parseSmokeReport, releaseSurfaces, type ReleaseIdentities, type SmokeReport } from "./smoke.ts";

/** Deadlines for every provider call and probe, and how often an activation may be retried. */
export const rollbackPolicySchema = z.strictObject({
  activationTimeoutMs: z.int().min(1).max(600_000),
  activationAttempts: z.int().min(1).max(5),
  smokeTimeoutMs: z.int().min(1).max(1_800_000),
  versionsTimeoutMs: z.int().min(1).max(120_000),
});
type RollbackPolicy = z.infer<typeof rollbackPolicySchema>;

type FailureFields =
  | { step: "activation"; target: DeployTarget; attempt: number; failure: "timeout" | "error" }
  | { step: "smoke" | "versions"; failure: StepFailure["failure"] };

/**
 * Where a caught failure is logged: the `warn(fields, message)` of an `@acme/logger` instance. Only the failure's
 * kind is logged, never the error, whose message may carry a token, host or raw response.
 */
export type RollbackLog = { warn(fields: FailureFields, message: string): void };
const failedStep = "Rollback step failed";

type ReleaseProvider = {
  /**
   * Serves the retained deployment built from `release` on one target: a Workers version on Cloudflare or a deploy
   * on Render. Activating the same release twice has the same effect as once, so only this call is retried.
   */
  activate(request: { target: DeployTarget; release: string; signal: AbortSignal }): Promise<void>;
};

export type ReleaseAdapters = {
  /** Serves the site and workspace Workers. */
  readonly cloudflare: ReleaseProvider;
  /** Serves the API. */
  readonly render: ReleaseProvider;
  /** Runs ticket 14's release smoke against `release` and resolves to its `SmokeReport`. */
  smoke(request: { release: string; signal: AbortSignal }): Promise<unknown>;
  /** Resolves to the applied migration names and the active published settings version. */
  readVersions(signal: AbortSignal): Promise<unknown>;
};

const providerOf = { site: "cloudflare", workspace: "cloudflare", api: "render" } as const;
const unobserved: ReleaseIdentities = { api: null, site: null, guest: null, workspace: null };

/** A reported identity that is not a release revision, kept out of evidence as this marker. */
const unrecognizedIdentity = "unrecognized";
export const observedIdentitiesSchema = z.record(
  z.enum(releaseSurfaces),
  z.union([releaseIdentitySchema, z.literal(unrecognizedIdentity)]).nullable(),
);

// A surface reports its identity in a header, which could hold anything. Evidence keeps only revisions.
function sanitizeIdentities(identities: SmokeReport["identities"]): ReleaseIdentities {
  const clean = { ...unobserved };
  for (const surface of releaseSurfaces) {
    const identity = identities[surface];
    clean[surface] =
      identity === null || releaseIdentitySchema.safeParse(identity).success ? identity : unrecognizedIdentity;
  }
  return clean;
}

export const activationSchema = z.strictObject({
  target: z.enum(deployTargets),
  provider: z.enum(["cloudflare", "render"]),
  release: releaseIdentitySchema,
  /** Zero for a `skipped` target: one before it failed, so it was never called. */
  attempts: z.int().nonnegative(),
  outcome: z.enum(["activated", "failed", "skipped"]),
  failure: z.enum(["timeout", "error"]).optional(),
});
type Activation = z.infer<typeof activationSchema>;

export const stepFailureSchema = z.strictObject({
  step: z.enum(["smoke", "versions"]),
  /** `unmatched-smoke`: the smoke report checked another release than the one just activated. */
  failure: z.enum(["timeout", "error", "invalid-response", "unmatched-smoke"]),
});
type StepFailure = z.infer<typeof stepFailureSchema>;

class DeadlineExceeded extends Error {
  override readonly name = "DeadlineExceeded";
}

// Races the call against its deadline, so an adapter that ignores the abort signal still cannot stall recovery.
async function withDeadline<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new DeadlineExceeded());
      controller.abort();
    }, ms);
  });
  try {
    return await Promise.race([run(controller.signal), expired]);
  } finally {
    clearTimeout(timer);
  }
}

const failureOf = (error: unknown) => (error instanceof DeadlineExceeded ? "timeout" : "error");

type Context = { adapters: ReleaseAdapters; policy: RollbackPolicy; log: RollbackLog };

async function activate({ adapters, policy, log }: Context, target: DeployTarget, release: string) {
  const provider = providerOf[target];
  const base = { target, provider, release } as const;
  let failure: Activation["failure"];
  for (let attempts = 1; attempts <= policy.activationAttempts; attempts += 1) {
    try {
      await withDeadline(policy.activationTimeoutMs, (signal) =>
        adapters[provider].activate({ target, release, signal }),
      );
      return { ...base, attempts, outcome: "activated" } satisfies Activation;
    } catch (error) {
      failure = failureOf(error);
      log.warn({ step: "activation", target, attempt: attempts, failure }, failedStep);
    }
  }
  return { ...base, attempts: policy.activationAttempts, outcome: "failed", failure } satisfies Activation;
}

// One run's context: every caught failure goes through `fail`, which records and logs it by kind.
type StepRun = Context & { fail(entry: StepFailure): void };

type Probe<T> = {
  readonly step: StepFailure["step"];
  readonly ms: number;
  readonly call: (signal: AbortSignal) => Promise<unknown>;
  readonly parse: (raw: unknown) => T;
};

async function probe<T>(run: StepRun, { step, ms, call, parse }: Probe<T>): Promise<T | undefined> {
  let raw: unknown;
  try {
    raw = await withDeadline(ms, call);
  } catch (error) {
    run.fail({ step, failure: failureOf(error) });
    return undefined;
  }
  try {
    return parse(raw);
  } catch {
    run.fail({ step, failure: "invalid-response" });
    return undefined;
  }
}

const readVersions = (run: StepRun) =>
  probe(run, {
    step: "versions",
    ms: run.policy.versionsTimeoutMs,
    call: (signal) => run.adapters.readVersions(signal),
    parse: (raw) => versionStateSchema.parse(raw),
  });

// Activates each target in turn and stops at the first that fails, recording the rest as `skipped`.
async function activateAll(run: Context, release: string) {
  const activations: Activation[] = [];
  let failed = false;
  for (const target of deployTargets) {
    const activation: Activation = failed
      ? { target, provider: providerOf[target], release, attempts: 0, outcome: "skipped" }
      : await activate(run, target, release);
    failed ||= activation.outcome === "failed";
    activations.push(activation);
  }
  return { activations, failed };
}

// Runs smoke against `release` and keeps the report only if it checked that release.
async function smokeOf(run: StepRun, release: string): Promise<SmokeReport | undefined> {
  const report = await probe(run, {
    step: "smoke",
    ms: run.policy.smokeTimeoutMs,
    call: (signal) => run.adapters.smoke({ release, signal }),
    parse: parseSmokeReport,
  });
  if (report === undefined || report.candidate === release) return report;
  run.fail({ step: "smoke", failure: "unmatched-smoke" });
  return undefined;
}

/**
 * Activates `release` on each target in turn and stops at the first that fails, recording the rest as `skipped`.
 * Runs smoke and reads versions only if all three serve it.
 */
async function deploy(run: StepRun, release: string) {
  const { activations, failed } = await activateAll(run, release);
  if (failed) return { activations, smoke: undefined, identities: unobserved, versions: undefined };
  const report = await smokeOf(run, release);
  return {
    activations,
    smoke: report === undefined ? undefined : summarizeSmoke(report),
    identities: report === undefined ? unobserved : sanitizeIdentities(report.identities),
    versions: await readVersions(run),
  };
}

/**
 * One run's provider steps. A failure becomes a typed entry in `stepFailures`, never the provider's message, so the
 * evidence file cannot carry tokens, hosts or raw responses.
 */
export function createSteps(adapters: ReleaseAdapters, policy: RollbackPolicy, log: RollbackLog) {
  const stepFailures: StepFailure[] = [];
  const run: StepRun = {
    adapters,
    policy,
    log,
    fail(entry) {
      stepFailures.push(entry);
      log.warn(entry, failedStep);
    },
  };
  return {
    stepFailures,
    versions: () => readVersions(run),
    deploy: (release: string) => deploy(run, release),
  };
}

export type Steps = ReturnType<typeof createSteps>;
