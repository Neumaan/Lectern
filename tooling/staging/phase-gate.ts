import { readFileSync } from "node:fs";
import { releaseIdentitySchema } from "@acme/config";
import { z } from "zod";
import {
  deployTargets,
  regresses,
  servesRelease,
  versionStateSchema,
  type VersionState,
} from "../release/rollback.ts";
import { parseRollbackEvidence } from "../release/rollback-evidence.ts";
import { parseSmokeReport, releaseSurfaces } from "../release/smoke.ts";

const checks = [
  "clean-setup",
  "hosted-checks",
  "staging-deployment",
  "live-access",
  "live-storage",
  "idle-and-monitoring",
  "rollback-safety",
  "k6",
  "zap-passive",
] as const;
const checkSchema = z.strictObject({
  candidate: releaseIdentitySchema,
  result: z.enum(["passed", "failed"]),
  evidence: z.string().regex(/^[a-z0-9][a-z0-9._/-]{0,159}$/u),
  base: releaseIdentitySchema.optional(),
});
const manifest = z.strictObject({
  environment: z.literal("staging"),
  candidate: releaseIdentitySchema,
  base: releaseIdentitySchema,
  checks: z.partialRecord(z.enum([...checks, "local-quality"]), checkSchema).optional(),
  recovery: z.strictObject({ date: z.iso.date(), result: z.enum(["passed", "failed", "waived"]) }).optional(),
  review: z
    .strictObject({
      deploymentIds: z.strictObject({
        api: z.string().regex(/^dep-[a-z0-9]+$/u),
        site: z.uuid(),
        workspace: z.uuid(),
      }),
      versions: versionStateSchema,
      cleanup: z.enum(["passed", "failed"]),
      unresolvedFindings: z.int().nonnegative(),
    })
    .optional(),
  smoke: z.strictObject({ recordedAt: z.iso.datetime(), report: z.unknown() }).optional(),
  rollback: z.unknown().optional(),
  redeploy: z.unknown().optional(),
});

type Manifest = z.infer<typeof manifest>;

function sameRelease(record: Manifest["smoke"], candidate: string, redeployedAt?: string) {
  if (record === undefined) return false;
  const smoke = parseSmokeReport(record.report);
  return (
    (redeployedAt === undefined || Date.parse(record.recordedAt) >= Date.parse(redeployedAt)) &&
    smoke.candidate === candidate &&
    smoke.qualified &&
    smoke.findings.length === 0 &&
    releaseSurfaces.every((surface) => smoke.identities[surface] === candidate)
  );
}

type RestoreEvidence = ReturnType<typeof parseRollbackEvidence>;

function activatedAll(record: RestoreEvidence, release: string) {
  return (
    record.activations.length === deployTargets.length &&
    deployTargets.every((target) =>
      record.activations.some(
        (step) => step.target === target && step.release === release && step.outcome === "activated",
      ),
    )
  );
}

function qualifiedRestore(
  record: RestoreEvidence,
  candidate: string,
  release: string,
  versions: VersionState | undefined,
) {
  return (
    record.environment === "staging" &&
    record.candidate === candidate &&
    versions !== undefined &&
    record.identities !== undefined &&
    record.stepFailures.length === 0 &&
    activatedAll(record, release) &&
    servesRelease(release, versions, {
      smoke: record.smoke,
      identities: record.identities,
      versions: record.versions.restored,
    })
  );
}

const preservesVersions = (before: VersionState | undefined, after: VersionState | undefined) =>
  before !== undefined && after !== undefined && !regresses(before, after);

function exercisedPredecessor(record: RestoreEvidence) {
  if (record.predecessor?.status !== "available" || record.candidateSmoke?.result !== "failed") return undefined;
  return record.candidateSmoke.cause === "release" ? record.predecessor.release : undefined;
}

function rollbackPassed(candidate: string, record: RestoreEvidence | undefined) {
  if (record?.kind !== "rollback" || record.result !== "candidate-reverted") return false;
  const { before, after } = record.versions;
  const predecessor = exercisedPredecessor(record);
  return (
    predecessor !== undefined &&
    predecessor !== candidate &&
    preservesVersions(before, after) &&
    qualifiedRestore(record, candidate, predecessor, after)
  );
}

function redeployPassed(
  candidate: string,
  record: RestoreEvidence | undefined,
  rollback: RestoreEvidence | undefined,
) {
  if (record?.kind !== "redeploy" || record.result !== "redeployed" || rollback === undefined) return false;
  return (
    Date.parse(record.recordedAt) >= Date.parse(rollback.recordedAt) &&
    preservesVersions(rollback.versions.restored, record.versions.before) &&
    qualifiedRestore(record, candidate, candidate, record.versions.before)
  );
}

const passed = (record: z.infer<typeof checkSchema> | undefined, candidate: string) =>
  record?.result === "passed" && record.candidate === candidate;

const reviewPassed = (review: Manifest["review"], redeploy: RestoreEvidence | undefined) =>
  review?.cleanup === "passed" &&
  review.unresolvedFindings === 0 &&
  preservesVersions(redeploy?.versions.restored, review.versions);

function parseManifest(raw: unknown) {
  const parsed = manifest.safeParse(raw);
  if (!parsed.success || parsed.data.candidate === parsed.data.base) throw new Error("Invalid Phase 5 evidence.");
  return parsed.data;
}

export function evaluatePhaseGate(raw: unknown) {
  const {
    candidate,
    base,
    checks: records,
    review,
    recovery,
    smoke,
    rollback: restore,
    redeploy: deployment,
  } = parseManifest(raw);
  const local = records?.["local-quality"];
  const rollback = restore === undefined ? undefined : parseRollbackEvidence(restore);
  const redeploy = deployment === undefined ? undefined : parseRollbackEvidence(deployment);
  const restored = rollbackPassed(candidate, rollback);
  const outcomes = {
    ...Object.fromEntries(checks.map((name) => [name, passed(records?.[name], candidate)])),
    "local-quality": local?.base === base && passed(local, candidate),
    recovery: recovery?.result === "passed",
    "deployment-smoke": sameRelease(smoke, candidate, redeploy?.recordedAt),
    rollback: restored,
    redeploy: restored && redeployPassed(candidate, redeploy, rollback),
    "final-review": reviewPassed(review, redeploy),
  };
  const blockers = Object.entries(outcomes)
    .filter(([, outcome]) => !outcome)
    .map(([name]) => name);
  return { candidate, base, result: blockers.length === 0 ? "passed" : "incomplete", blockers };
}

/** Evaluates the evidence file named in `args`, prints the result and returns the exit code. */
export function runPhaseGateCommand(args: readonly string[]): number {
  try {
    const [file] = z.tuple([z.string().min(1)]).parse(args);
    const result = evaluatePhaseGate(JSON.parse(readFileSync(file, "utf8")));
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return result.result === "passed" ? 0 : 1;
  } catch {
    process.stderr.write("Invalid Phase 5 evidence or usage. Supply one evidence JSON file.\n");
    return 2;
  }
}

if (import.meta.main) process.exitCode = runPhaseGateCommand(process.argv.slice(2));
