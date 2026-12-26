import { releaseIdentitySchema } from "@acme/config";
import type { GitHubClient } from "./github.ts";
import type { ReleasePredecessor } from "./predecessor.ts";
import type { ReleaseIdentities } from "./smoke.ts";

/** Every value a run can pass. A gate after migrations must pass the job's result, never `not-run`. */
export const migrationResults = ["not-run", "success", "failure", "cancelled", "skipped"] as const;

export type GateRequest = {
  candidate: string;
  /** The event that started the run, as GitHub names it. Only `workflow_dispatch` is a manual release. */
  trigger: string;
  /** The branch every release comes from. */
  branch: string;
  /** Check names that must have concluded `success` on the candidate. */
  requiredChecks: readonly string[];
  /** `not-run` before migrations run, then the migration job's result as GitHub reports it. */
  migration: (typeof migrationResults)[number];
  /** The release identity each surface serves now. */
  deployed: ReleaseIdentities;
};

/** `ready-to-migrate` before migrations run, `ready-to-deploy` after they succeed. Kebab-case, like every release reason. */
export const gateVerdicts = ["refused", "ready-to-migrate", "ready-to-deploy"] as const;

/**
 * Why the gate refused a candidate. Every release stop and refusal reason is kebab-case: these, the
 * gate verdicts, the predecessor's `none` reasons and the smoke finding categories.
 */
export const gateRefusalReasons = [
  "invalid-candidate",
  "not-manual",
  "not-on-branch",
  "no-required-checks",
  "check-not-run",
  "check-incomplete",
  "check-failed",
  "migration-failed",
] as const;

/** `message` is a sanitized sentence for the job summary. */
export type GateRefusal = { reason: (typeof gateRefusalReasons)[number]; message: string };

export type GateDecision = {
  verdict: (typeof gateVerdicts)[number];
  /** Any refusal stops the release. */
  refusals: GateRefusal[];
  predecessor: ReleasePredecessor;
};

type GateDependencies = { github: GitHubClient; clock: () => Date };

const refusal = (reason: GateRefusal["reason"], message: string): GateRefusal => ({ reason, message });

async function checkRefusals(github: GitHubClient, commit: string, names: readonly string[], subject: string) {
  if (names.length === 0) return [refusal("no-required-checks", "No required checks are configured.")];
  const refusals: GateRefusal[] = [];
  for (const name of names) {
    const run = await github.latestCheckRun(commit, name);
    const check = `Required check ${name}`;
    if (run === undefined) refusals.push(refusal("check-not-run", `${check} has not run on the ${subject}.`));
    else if (run.status !== "completed")
      refusals.push(refusal("check-incomplete", `${check} is ${run.status} on the ${subject}.`));
    else if (run.conclusion !== "success") {
      const message = `${check} concluded ${run.conclusion ?? "nothing"} on the ${subject}.`;
      refusals.push(refusal("check-failed", message));
    }
  }
  return refusals;
}

async function findPredecessor(request: GateRequest, github: GitHubClient) {
  const identities = new Set(Object.values(request.deployed));
  if (identities.has(null)) return "unidentified-surface";
  const [release, ...others] = [...identities];
  if (release === null || release === undefined || others.length > 0) return "mixed-revisions";
  if (release === request.candidate) return "candidate-already-deployed";
  if ((await github.compare(release, request.candidate)) !== "ahead") return "not-an-ancestor";
  if ((await checkRefusals(github, release, request.requiredChecks, "predecessor")).length > 0)
    return "unverified";
  return { release };
}

function migrationRefusals(migration: GateRequest["migration"]) {
  if (migration === "not-run" || migration === "success") return [];
  return [refusal("migration-failed", `Migrations ended with ${migration}. Deployment stops.`)];
}

/**
 * Decides whether a candidate may proceed. It must be a full SHA on the release branch's first-parent
 * history, where its check runs attach, started manually,
 * with every required check green and, once migrations have run, a successful migration result. It also
 * records which deployed release, if any, rollback could safely restore.
 */
export async function evaluateReleaseGate(
  request: GateRequest,
  { github, clock }: GateDependencies,
): Promise<GateDecision> {
  const recorded = { schemaVersion: 1, candidate: request.candidate, recordedAt: clock().toISOString() } as const;
  const refusals: GateRefusal[] = [];
  if (!releaseIdentitySchema.safeParse(request.candidate).success) {
    refusals.push(refusal("invalid-candidate", "The candidate must be a full commit SHA."));
    return { verdict: "refused", refusals, predecessor: { ...recorded, status: "none", reason: "unverified" } };
  }
  if (request.trigger !== "workflow_dispatch") {
    const message = `Releases start only from a manual workflow_dispatch run, not ${request.trigger}.`;
    refusals.push(refusal("not-manual", message));
  }
  if (!(await github.onFirstParentHistory(request.branch, request.candidate))) {
    const message = `Candidate ${request.candidate} is not on the first-parent history of ${request.branch}.`;
    refusals.push(refusal("not-on-branch", message));
  }
  refusals.push(...(await checkRefusals(github, request.candidate, request.requiredChecks, "candidate")));
  refusals.push(...migrationRefusals(request.migration));
  const found = await findPredecessor(request, github);
  const predecessor: ReleasePredecessor =
    typeof found === "string"
      ? { ...recorded, status: "none", reason: found }
      : { ...recorded, status: "available", release: found.release };
  if (refusals.length > 0) return { verdict: "refused", refusals, predecessor };
  const verdict = request.migration === "not-run" ? "ready-to-migrate" : "ready-to-deploy";
  return { verdict, refusals, predecessor };
}
