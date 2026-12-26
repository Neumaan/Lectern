import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import {
  releaseIdentitiesSchema,
  releaseIdentitySchema,
  smokeOutcomeSchema,
  versionStateSchema,
} from "./rollback.ts";
import { activationSchema, stepFailureSchema } from "./rollback-steps.ts";

const results = [
  "proceed",
  "version_regressed",
  "versions_unavailable",
  "provider_outage",
  "ambiguous_failure",
  "missing_predecessor",
  "invalid_predecessor",
  "incompatible_predecessor",
  "restore_failed",
  "candidate_reverted",
  "redeployed",
  "redeploy_failed",
] as const;
export type EvidenceResult = (typeof results)[number];

// Evidence holds only these fields: revisions, enums, migration names and counts. Provider messages, hosts, tokens
// and raw responses have nowhere to go, and a draft that tries to add one is refused before anything is written.
const evidenceSchema = z.strictObject({
  recordVersion: z.literal(1),
  kind: z.enum(["rollback", "redeploy"]),
  recordedAt: z.iso.datetime(),
  environment: z.enum(["staging", "production"]),
  candidate: releaseIdentitySchema,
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
  identities: releaseIdentitiesSchema.optional(),
  result: z.enum(results),
});
export type EvidenceDraft = Omit<z.input<typeof evidenceSchema>, "recordVersion" | "recordedAt">;

/** Writes one new file per run and returns its path. An existing file is never overwritten. */
export async function writeEvidence(directory: string, recordedAt: Date, draft: EvidenceDraft): Promise<string> {
  const stamp = recordedAt.toISOString();
  const evidence = evidenceSchema.parse({ recordVersion: 1, recordedAt: stamp, ...draft });
  const file = join(directory, `${evidence.kind}-${stamp.replace(/[:.]/gu, "-")}.json`);
  await mkdir(directory, { recursive: true });
  await writeFile(file, `${JSON.stringify(evidence, null, 2)}\n`, { flag: "wx" });
  return file;
}
