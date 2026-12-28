import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { releaseIdentitySchema } from "@acme/config";
import { z } from "zod";
import { rollbackStopReasons, smokeOutcomeSchema, versionStateSchema } from "./rollback.ts";
import { activationSchema, observedIdentitiesSchema, stepFailureSchema } from "./rollback-steps.ts";

/** How a run ended. Kebab-case, like every release reason. */
export const evidenceResults = ["proceed", ...rollbackStopReasons, "redeployed", "redeploy-failed"] as const;
export type EvidenceResult = (typeof evidenceResults)[number];

// Evidence holds only these fields: revisions, enums, smoke finding categories, migration names and counts.
// Provider messages, hosts, tokens and raw responses have nowhere to go, and a draft that tries to add one is
// refused before anything is written. The candidate is operator input, so one that is not a revision is kept as
// `null` and the run is still recorded.
const evidenceSchema = z.strictObject({
  recordVersion: z.literal(1),
  kind: z.enum(["rollback", "redeploy"]),
  recordedAt: z.iso.datetime(),
  /** Tells apart runs that land on the same millisecond. Lowercase letters, digits and hyphens only. */
  runId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/u),
  environment: z.enum(["staging", "production"]),
  candidate: releaseIdentitySchema.nullable(),
  predecessor: z
    .strictObject({
      status: z.enum(["available", "none", "missing", "invalid"]),
      release: releaseIdentitySchema.optional(),
    })
    .optional(),
  candidateSmoke: smokeOutcomeSchema.optional(),
  versions: z.strictObject({
    before: versionStateSchema.optional(),
    after: versionStateSchema.optional(),
    restored: versionStateSchema.optional(),
  }),
  activations: z.array(activationSchema),
  stepFailures: z.array(stepFailureSchema),
  smoke: smokeOutcomeSchema.optional(),
  identities: observedIdentitiesSchema.optional(),
  result: z.enum(evidenceResults),
});
export type EvidenceDraft = Omit<z.input<typeof evidenceSchema>, "recordVersion" | "recordedAt" | "runId">;

export function parseRollbackEvidence(raw: unknown) {
  const parsed = evidenceSchema.safeParse(raw);
  if (!parsed.success) throw new Error("Invalid rollback evidence.");
  return parsed.data;
}

/**
 * Writes one new file per run, named by its time and run ID, and returns its path. An existing file is never
 * overwritten, even if a run ID repeats.
 */
export async function writeEvidence(
  directory: string,
  { recordedAt, runId }: { readonly recordedAt: Date; readonly runId: string },
  draft: EvidenceDraft,
): Promise<string> {
  const stamp = recordedAt.toISOString();
  const candidate = releaseIdentitySchema.safeParse(draft.candidate).data ?? null;
  const evidence = evidenceSchema.parse({ recordVersion: 1, recordedAt: stamp, runId, ...draft, candidate });
  const file = join(directory, `${evidence.kind}-${stamp.replace(/[:.]/gu, "-")}-${evidence.runId}.json`);
  await mkdir(directory, { recursive: true });
  await writeFile(file, `${JSON.stringify(evidence, null, 2)}\n`, { flag: "wx" });
  return file;
}
