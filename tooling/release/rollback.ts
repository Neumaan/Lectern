import { releaseIdentitySchema } from "@acme/config";
import { z } from "zod";
import { releasePredecessorSchema } from "./predecessor.ts";
import type { ReleaseIdentities, SmokeFinding, SmokeReport } from "./smoke.ts";

/** What a revert redeploys: the site Worker (which also serves the guest hostname), the workspace Worker and the Render API. */
export const deployTargets = ["site", "workspace", "api"] as const;
export type DeployTarget = (typeof deployTargets)[number];

const migrationNameSchema = z.string().regex(/^\d{4}_[a-z0-9_]+(?:\.concurrent)?\.sql$/u);
export const versionStateSchema = z.strictObject({
  appliedMigrations: z.array(migrationNameSchema).max(10_000),
  settingsVersion: z.int().nonnegative(),
});
export type VersionState = z.infer<typeof versionStateSchema>;

type SmokeCategory = SmokeFinding["category"];

/**
 * Which smoke findings show that the new release itself is at fault. Decision Q35: revert only when smoke fails
 * because of the new release and a verified compatible predecessor exists; otherwise stop promotion for review.
 *
 * - `release`: `isolation`, `admin-route`, `redirect`, `cache`, `indexing`, `asset`, and `status` when the probe
 *   answered below 500. The deployed code chose the wrong route, status, header or build output.
 * - `ambiguous`: `unreachable` (a provider outage, DNS or the network look the same), `status` answered 5xx (a
 *   gateway error and a crashed process look the same), `https` (origin configuration, not the release) and
 *   `identity` (a surface serves another release, so the deployment is mixed and reverting may not help).
 *
 * One ambiguous finding makes the whole failure ambiguous.
 */
const findingCause = {
  unreachable: "ambiguous",
  status: "release",
  isolation: "release",
  "admin-route": "release",
  redirect: "release",
  cache: "release",
  indexing: "release",
  asset: "release",
  https: "ambiguous",
  identity: "ambiguous",
} as const satisfies Record<SmokeCategory, "release" | "ambiguous">;

const smokeCategorySchema = z.custom<SmokeCategory>(
  (value) => typeof value === "string" && Object.hasOwn(findingCause, value),
);

/** What rollback keeps of a smoke report: whether it passed and, if not, its cause and finding categories. */
export const smokeOutcomeSchema = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("passed") }),
  z.strictObject({
    result: z.literal("failed"),
    cause: z.enum(["release", "ambiguous"]),
    categories: z.array(smokeCategorySchema).max(Object.keys(findingCause).length),
  }),
]);
export type SmokeOutcome = z.infer<typeof smokeOutcomeSchema>;

const causeOf = (finding: SmokeFinding) =>
  finding.category === "status" && finding.observed >= 500 ? "ambiguous" : findingCause[finding.category];

/** Attributes a smoke report's findings. A report that names no finding but did not qualify is ambiguous. */
export function summarizeSmoke(report: SmokeReport): SmokeOutcome {
  if (report.qualified && report.findings.length === 0) return { result: "passed" };
  const categories = [...new Set(report.findings.map(({ category }) => category))].toSorted();
  const blamesRelease = report.findings.length > 0 && report.findings.every((f) => causeOf(f) === "release");
  return { result: "failed", cause: blamesRelease ? "release" : "ambiguous", categories };
}

/** What the reverted release served once every target was activated. `undefined` marks a step that could not finish. */
export type RestoreObservation = {
  readonly smoke: SmokeOutcome | undefined;
  readonly identities: ReleaseIdentities;
  readonly versions: VersionState | undefined;
};

export type RollbackInput = {
  readonly candidate: string;
  /** The candidate's smoke report, as `parseSmokeReport` returns it. */
  readonly smoke: SmokeReport;
  /** Ticket 14's predecessor record, validated here. */
  readonly predecessor: unknown;
  /** Versions recorded before the candidate's migrations, and read after its deployment. */
  readonly versions: { readonly before: VersionState; readonly after: VersionState | undefined };
  /** Present once a decided revert ran. */
  readonly restore?: RestoreObservation | undefined;
};

/** Why recovery stopped. Kebab-case, like every release reason. */
export const rollbackStopReasons = [
  "invalid-candidate",
  "invalid-versions",
  "version-regressed",
  "versions-unavailable",
  "unmatched-smoke",
  "ambiguous-failure",
  "missing-predecessor",
  "invalid-predecessor",
  "incompatible-predecessor",
  "restore-failed",
  "candidate-reverted",
] as const;
type StopReason = (typeof rollbackStopReasons)[number];

export type RollbackDecision =
  | { readonly action: "proceed" }
  | { readonly action: "revert"; readonly targets: typeof deployTargets; readonly release: string }
  | { readonly action: "stop"; readonly reason: StopReason };

const stop = (reason: StopReason): RollbackDecision => ({ action: "stop", reason });

// Migrations are additive and published settings stay current, so a later state must keep every earlier version.
export function regresses(from: VersionState, to: VersionState): boolean {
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

/** Validates ticket 14's predecessor record and keeps only what rollback and its evidence use. */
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
  none: "missing-predecessor",
  missing: "missing-predecessor",
  invalid: "invalid-predecessor",
} as const;

function chooseRevert(input: RollbackInput): RollbackDecision {
  const record = readPredecessor(input.predecessor);
  if (record.status !== "available") return stop(unusable[record.status]);
  if (record.candidate !== input.candidate || record.release === input.candidate) {
    return stop("incompatible-predecessor");
  }
  return { action: "revert", targets: deployTargets, release: record.release };
}

function beforeRestore(input: RollbackInput): RollbackDecision {
  if (input.smoke.candidate !== input.candidate) return stop("unmatched-smoke");
  const smoke = summarizeSmoke(input.smoke);
  if (smoke.result === "passed") return { action: "proceed" };
  if (smoke.cause !== "release") return stop("ambiguous-failure");
  return chooseRevert(input);
}

/**
 * Decides one step of recovery. Call it with the candidate's smoke report to learn whether to proceed, revert or
 * stop; after a revert, call it again with `restore`. A revert is only ever followed by a stop, so recovery cannot
 * loop.
 */
export function decideRollback(input: RollbackInput): RollbackDecision {
  if (!releaseIdentitySchema.safeParse(input.candidate).success) return stop("invalid-candidate");
  const { before, after } = input.versions;
  if (after === undefined) return stop("versions-unavailable");
  if (regresses(before, after)) return stop("version-regressed");
  const decision = beforeRestore(input);
  if (input.restore === undefined) return decision;
  if (decision.action !== "revert") return stop("restore-failed");
  return stop(servesRelease(decision.release, after, input.restore) ? "candidate-reverted" : "restore-failed");
}
