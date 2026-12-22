import { artifactTypeKeySchema } from "@acme/config";
import { artifactIdSchema, tenantIdSchema, userIdSchema } from "@acme/ids";
import { z } from "zod";

export const publishingModeSchema = z.enum(["manual", "live-updates"]);

export const artifactRevisionSchema = z
  .object({
    number: z.number().int().positive(),
    savedAt: z.iso.datetime(),
    content: z.unknown(),
  })
  .strict();

function validateRevisionInvariants(
  artifact: {
    currentRevisionNumber: number;
    publishedRevisionNumber: number | null;
    revisions: readonly { number: number }[];
  },
  ctx: z.RefinementCtx,
) {
  const numbers = artifact.revisions.map((revision) => revision.number);
  const unique = new Set(numbers);
  if (unique.size !== numbers.length) {
    ctx.addIssue({ code: "custom", path: ["revisions"], message: "Revision numbers must be unique." });
  }
  const latest = Math.max(...numbers);
  if (artifact.currentRevisionNumber !== latest || !unique.has(artifact.currentRevisionNumber)) {
    ctx.addIssue({
      code: "custom",
      path: ["currentRevisionNumber"],
      message: "currentRevisionNumber must match the latest saved revision.",
    });
  }
  if (artifact.publishedRevisionNumber !== null && !unique.has(artifact.publishedRevisionNumber)) {
    ctx.addIssue({
      code: "custom",
      path: ["publishedRevisionNumber"],
      message: "publishedRevisionNumber must reference an existing revision.",
    });
  }
}

export const artifactSchema = z
  .object({
    id: artifactIdSchema,
    tenantId: tenantIdSchema,
    ownerId: userIdSchema,
    originatingChatId: z.string().min(1),
    typeKey: artifactTypeKeySchema,
    title: z.string().min(1),
    publishingMode: publishingModeSchema,
    currentRevisionNumber: z.number().int().positive(),
    publishedRevisionNumber: z.number().int().positive().nullable(),
    revisions: z.array(artifactRevisionSchema).min(1),
  })
  .strict()
  .superRefine(validateRevisionInvariants);

export type PublishingMode = z.infer<typeof publishingModeSchema>;
export type ArtifactRevision = z.infer<typeof artifactRevisionSchema>;
export type Artifact = z.infer<typeof artifactSchema>;

export type SaveRevisionInput = {
  content: unknown;
  savedAt: string;
  title?: string;
};

export function saveRevision(artifact: Artifact, input: SaveRevisionInput): Artifact {
  const nextNumber = artifact.currentRevisionNumber + 1;
  const nextRevision: ArtifactRevision = {
    number: nextNumber,
    savedAt: input.savedAt,
    content: input.content,
  };
  return artifactSchema.parse({
    ...artifact,
    title: input.title ?? artifact.title,
    currentRevisionNumber: nextNumber,
    revisions: [...artifact.revisions, nextRevision],
  });
}

export function publishRevision(artifact: Artifact, revisionNumber = artifact.currentRevisionNumber): Artifact {
  const exists = artifact.revisions.some((revision) => revision.number === revisionNumber);
  if (!exists) {
    throw new Error(`Revision ${revisionNumber} does not exist on this Artifact.`);
  }
  return artifactSchema.parse({
    ...artifact,
    publishedRevisionNumber: revisionNumber,
  });
}
