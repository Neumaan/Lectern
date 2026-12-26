import { z } from "zod";

/** What a revert redeploys: the site Worker (which also serves the share hostname), the workspace Worker and the Render API. */
export const deployTargets = ["site", "workspace", "api"] as const;
export type DeployTarget = (typeof deployTargets)[number];

/** A full, lowercase Git object ID, as ticket 14's `releaseIdentitySchema` defines it. */
export const releaseIdentitySchema = z.string().regex(/^(?!0+$)(?:[0-9a-f]{40}|[0-9a-f]{64})$/u);

/** The release each hostname reports, keyed as ticket 14's `ReleaseIdentities`. `null` means none was observed. */
const observedIdentity = releaseIdentitySchema.nullable();
export const releaseIdentitiesSchema = z.strictObject({
  api: observedIdentity,
  site: observedIdentity,
  share: observedIdentity,
  workspace: observedIdentity,
});
type ReleaseIdentities = z.infer<typeof releaseIdentitiesSchema>;

const migrationNameSchema = z.string().regex(/^\d{4}_[a-z0-9_]+(?:\.concurrent)?\.sql$/u);
export const versionStateSchema = z.strictObject({
  appliedMigrations: z.array(migrationNameSchema).max(10_000),
  settingsVersion: z.int().nonnegative(),
});
export type VersionState = z.infer<typeof versionStateSchema>;

export const smokeOutcomeSchema = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("passed") }),
  z.strictObject({ result: z.literal("failed"), attribution: z.enum(["candidate", "provider", "unknown"]) }),
]);
export type SmokeOutcome = z.infer<typeof smokeOutcomeSchema>;

const recorded = { schemaVersion: z.literal(1), candidate: releaseIdentitySchema, recordedAt: z.iso.datetime() };
const noPredecessorReasons = [
  "mixed-revisions",
  "unidentified-surface",
  "candidate-already-deployed",
  "not-an-ancestor",
  "unverified",
] as const;
/** The record ticket 14's release gate writes when it admits `candidate`. Field for field the same schema. */
const releasePredecessorSchema = z.discriminatedUnion("status", [
  z.strictObject({ ...recorded, status: z.literal("available"), release: releaseIdentitySchema }),
  z.strictObject({ ...recorded, status: z.literal("none"), reason: z.enum(noPredecessorReasons) }),
]);

/** What the reverted release served once every target was activated. `undefined` marks a step that could not finish. */
export type RestoreObservation = {
  readonly smoke: SmokeOutcome | undefined;
  readonly identities: ReleaseIdentities;
  readonly versions: VersionState | undefined;
};

export type RollbackInput = {
  readonly candidate: string;
  readonly smoke: SmokeOutcome;
  /** Ticket 14's predecessor file contents, validated here. */
  readonly predecessor: unknown;
  /** Versions recorded before the candidate's migrations, and read after its deployment. */
  readonly versions: { readonly before: VersionState; readonly after: VersionState | undefined };
  /** Present once a decided revert ran. */
  readonly restore?: RestoreObservation | undefined;
};

type StopReason =
  | "version_regressed"
  | "versions_unavailable"
  | "provider_outage"
  | "ambiguous_failure"
  | "missing_predecessor"
  | "invalid_predecessor"
  | "incompatible_predecessor"
  | "restore_failed"
  | "candidate_reverted";

export type RollbackDecision =
  | { readonly action: "proceed" }
  | { readonly action: "revert"; readonly targets: typeof deployTargets; readonly release: string }
  | { readonly action: "stop"; readonly reason: StopReason };

const stop = (reason: StopReason): RollbackDecision => ({ action: "stop", reason });
const unattributed = { provider: "provider_outage", unknown: "ambiguous_failure" } as const;

// Migrations are additive and published settings stay current, so a later state must keep every earlier version.
function regresses(from: VersionState, to: VersionState): boolean {
  const applied = new Set(to.appliedMigrations);
  return to.settingsVersion < from.settingsVersion || from.appliedMigrations.some((name) => !applied.has(name));
}

/** True when smoke passed, every hostname serves `release` and no version went back from `previous`. */
export function servesRelease(release: string, previous: VersionState, observed: RestoreObservation): boolean {
  return (
    observed.smoke?.result === "passed" &&
    Object.values(observed.identities).every((identity) => identity === release) &&
    observed.versions !== undefined &&
    !regresses(previous, observed.versions)
  );
}

type PredecessorSummary =
  | { readonly status: "available"; readonly candidate: string; readonly release: string }
  | { readonly status: "none" | "missing" | "invalid" };

/** Validates ticket 14's predecessor file contents and keeps only what rollback and its evidence use. */
export function readPredecessor(raw: unknown): PredecessorSummary {
  if (raw === undefined || raw === null) return { status: "missing" };
  const parsed = releasePredecessorSchema.safeParse(raw);
  if (!parsed.success) return { status: "invalid" };
  const record = parsed.data;
  return record.status === "none"
    ? { status: "none" }
    : { status: "available", candidate: record.candidate, release: record.release };
}

const unusable = {
  none: "missing_predecessor",
  missing: "missing_predecessor",
  invalid: "invalid_predecessor",
} as const;

function chooseRevert(input: RollbackInput): RollbackDecision {
  const record = readPredecessor(input.predecessor);
  if (record.status !== "available") return stop(unusable[record.status]);
  if (record.candidate !== input.candidate || record.release === input.candidate) {
    return stop("incompatible_predecessor");
  }
  return { action: "revert", targets: deployTargets, release: record.release };
}

function beforeRestore(input: RollbackInput): RollbackDecision {
  if (input.smoke.result === "passed") return { action: "proceed" };
  if (input.smoke.attribution !== "candidate") return stop(unattributed[input.smoke.attribution]);
  return chooseRevert(input);
}

/**
 * Decides one step of recovery. Call it with the candidate's smoke to learn whether to proceed, revert or stop;
 * after a revert, call it again with `restore`. A revert is only ever followed by a stop, so recovery cannot loop.
 */
export function decideRollback(input: RollbackInput): RollbackDecision {
  const { before, after } = input.versions;
  if (after === undefined) return stop("versions_unavailable");
  if (regresses(before, after)) return stop("version_regressed");
  const decision = beforeRestore(input);
  if (input.restore === undefined) return decision;
  if (decision.action !== "revert") return stop("restore_failed");
  return stop(servesRelease(decision.release, after, input.restore) ? "candidate_reverted" : "restore_failed");
}
