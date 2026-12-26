import { releaseIdentitySchema } from "@acme/config";
import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";

/** Why the gate found no release that rollback could restore. Kebab-case, like every release reason. */
const noPredecessorReasons = [
  "mixed-revisions",
  "unidentified-surface",
  "candidate-already-deployed",
  "not-an-ancestor",
  "unverified",
] as const;

const recorded = {
  schemaVersion: z.literal(1),
  candidate: releaseIdentitySchema,
  recordedAt: z.iso.datetime(),
};

/**
 * The release every surface served when the gate admitted `candidate`. `available` names a compatible
 * predecessor: an ancestor of the candidate on the release branch whose required checks passed. `none`
 * means rollback has nothing safe to restore and promotion must stop on a failed smoke.
 */
export const releasePredecessorSchema = z.discriminatedUnion("status", [
  z.strictObject({ ...recorded, status: z.literal("available"), release: releaseIdentitySchema }),
  z.strictObject({ ...recorded, status: z.literal("none"), reason: z.enum(noPredecessorReasons) }),
]);

export type ReleasePredecessor = z.infer<typeof releasePredecessorSchema>;

export async function writeReleasePredecessor(path: string, record: ReleasePredecessor): Promise<void> {
  await writeFile(path, `${JSON.stringify(releasePredecessorSchema.parse(record), null, 2)}\n`);
}

/** Validates a predecessor record from any source, such as the gate job's `predecessor` output. */
export function parseReleasePredecessor(raw: unknown): ReleasePredecessor {
  const parsed = releasePredecessorSchema.safeParse(raw);
  if (!parsed.success) throw new Error("Invalid release predecessor record.");
  return parsed.data;
}

export async function readReleasePredecessor(path: string): Promise<ReleasePredecessor> {
  return parseReleasePredecessor(JSON.parse(await readFile(path, "utf8")));
}
