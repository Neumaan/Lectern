import { releaseIdentitySchema } from "@acme/config";
import { createLogger } from "@acme/logger";
import { writeEvidence, type EvidenceDraft, type EvidenceResult } from "./rollback-evidence.ts";
import {
  createSteps,
  rollbackPolicySchema,
  type ReleaseAdapters,
  type RollbackLog,
  type Steps,
} from "./rollback-steps.ts";
import {
  decideRollback,
  readPredecessor,
  servesRelease,
  summarizeSmoke,
  versionStateSchema,
  type RollbackDecision,
} from "./rollback.ts";
import type { SmokeReport } from "./smoke.ts";

export type RollbackExecutorOptions = {
  readonly adapters: ReleaseAdapters;
  /** Deadlines and activation attempts, validated against `rollbackPolicySchema`. */
  readonly policy: unknown;
  readonly evidenceDirectory: string;
  readonly clock: () => Date;
  /** Returns a new ID for each run, so two runs in the same millisecond keep separate evidence files. */
  readonly runId: () => string;
  /** Receives each caught step failure by kind. Pass an `@acme/logger` instance. */
  readonly log: RollbackLog;
};

type Environment = EvidenceDraft["environment"];

export type RecoveryInput = {
  readonly environment: Environment;
  readonly candidate: string;
  /** The candidate's own smoke report, as `parseSmokeReport` returns it. */
  readonly smoke: SmokeReport;
  /** Ticket 14's predecessor record. */
  readonly predecessor: unknown;
  /** Versions recorded before the candidate's migrations ran, validated against `versionStateSchema`. */
  readonly before: unknown;
};

const resultOf = (decision: RollbackDecision): EvidenceResult =>
  decision.action === "stop" ? decision.reason : "proceed";

function summarize(raw: unknown): EvidenceDraft["predecessor"] {
  const record = readPredecessor(raw);
  return record.status === "available"
    ? { status: record.status, release: record.release }
    : { status: record.status };
}

type EvidenceDraftBase = Omit<EvidenceDraft, "stepFailures">;

type Run = {
  readonly adapters: ReleaseAdapters;
  readonly policy: ReturnType<typeof rollbackPolicySchema.parse>;
  readonly log: RollbackLog;
  record(steps: Steps, draft: EvidenceDraftBase): Promise<string>;
};

// Ends a recovery run: writes its evidence with the decision as the result.
async function concluded(
  run: Run,
  steps: Steps,
  decision: RollbackDecision,
  draft: Omit<EvidenceDraftBase, "result">,
) {
  return { decision, evidenceFile: await run.record(steps, { ...draft, result: resultOf(decision) }) };
}

async function recover(run: Run, input: RecoveryInput) {
  const steps = createSteps(run.adapters, run.policy, run.log);
  const shared = {
    kind: "rollback",
    environment: input.environment,
    candidate: input.candidate,
    predecessor: summarize(input.predecessor),
    candidateSmoke: summarizeSmoke(input.smoke),
  } as const;
  const parsedBefore = versionStateSchema.safeParse(input.before);
  if (!parsedBefore.success) {
    // Without the versions from before the candidate, no comparison can show that nothing went back.
    const invalid = { action: "stop", reason: "invalid-versions" } as const;
    return concluded(run, steps, invalid, { ...shared, versions: {}, activations: [] });
  }
  const before = parsedBefore.data;
  const after = await steps.versions();
  const decisionInput = { ...input, versions: { before, after } };
  const first = decideRollback(decisionInput);
  if (first.action !== "revert") {
    return concluded(run, steps, first, { ...shared, versions: { before, after }, activations: [] });
  }
  const { versions: restored, ...observed } = await steps.deploy(first.release);
  const decision = decideRollback({ ...decisionInput, restore: { ...observed, versions: restored } });
  return concluded(run, steps, decision, { ...shared, ...observed, versions: { before, after, restored } });
}

// Serves the intended candidate again after a rehearsal and checks it like any release. It never reverts.
async function redeploy(run: Run, input: { readonly environment: Environment; readonly candidate: string }) {
  const steps = createSteps(run.adapters, run.policy, run.log);
  if (!releaseIdentitySchema.safeParse(input.candidate).success) {
    // Nothing is served for a value that names no release, but the run is still recorded.
    const result = "invalid-candidate";
    const draft = {
      kind: "redeploy",
      ...input,
      versions: {},
      activations: [],
      result,
    } satisfies EvidenceDraftBase;
    return { result, evidenceFile: await run.record(steps, draft) };
  }
  const before = await steps.versions();
  const deployed = before === undefined ? undefined : await steps.deploy(input.candidate);
  const verified =
    before !== undefined && deployed !== undefined && servesRelease(input.candidate, before, deployed);
  const result = verified ? "redeployed" : "redeploy-failed";
  const { versions: restored, ...observed } = deployed ?? { activations: [] };
  const draft = { kind: "redeploy", ...input, ...observed, versions: { before, restored }, result } as const;
  return { result, evidenceFile: await run.record(steps, draft) };
}

/**
 * Restores a verified compatible predecessor when the candidate's smoke calls for it, and redeploys the candidate on
 * request. Every run writes one sanitized evidence file. Nothing here lowers a migration or settings version: the
 * adapters can only serve a retained release, run smoke and read versions.
 */
export function createRollbackExecutor(options: RollbackExecutorOptions) {
  const run: Run = {
    adapters: options.adapters,
    policy: rollbackPolicySchema.parse(options.policy),
    log: options.log,
    record: (steps, draft) =>
      writeEvidence(
        options.evidenceDirectory,
        { recordedAt: options.clock(), runId: options.runId() },
        { ...draft, stepFailures: steps.stepFailures },
      ),
  };
  return {
    recover: (input: RecoveryInput) => recover(run, input),
    redeploy: (input: Parameters<typeof redeploy>[1]) => redeploy(run, input),
  };
}

/**
 * The executor as the operator command builds it: step failures go to an `@acme/logger` instance, which writes to
 * standard output unless `destination` says otherwise.
 */
export function createLoggedRollbackExecutor(
  options: Omit<RollbackExecutorOptions, "log">,
  destination?: Parameters<typeof createLogger>[0],
) {
  return createRollbackExecutor({ ...options, log: createLogger(destination) });
}
