import { artifactIdSchema, tenantIdSchema, userIdSchema } from "@acme/ids";
import { describe, expect, test } from "vitest";
import { artifactSchema, publishRevision, saveRevision } from "../index.ts";

const sampleArtifact = artifactSchema.parse({
  id: artifactIdSchema.parse("01945c10-0000-7000-8000-000000000101"),
  tenantId: tenantIdSchema.parse("01945c10-0000-7000-8000-000000000102"),
  ownerId: userIdSchema.parse("01945c10-0000-7000-8000-000000000103"),
  originatingChatId: "chat-001",
  typeKey: "slides",
  title: "Q4 Review",
  publishingMode: "manual",
  currentRevisionNumber: 1,
  publishedRevisionNumber: 1,
  revisions: [{ number: 1, savedAt: "2026-12-20T10:00:00.000Z", content: { slides: ["Intro"] } }],
});

describe("Artifact lifecycle contract", () => {
  test("saving a revision preserves identity, owner and fixed type while leaving published revision unchanged", () => {
    const saved = saveRevision(sampleArtifact, {
      content: { slides: ["Intro", "Metrics"] },
      savedAt: "2026-12-20T10:05:00.000Z",
      title: "Q4 Board Review",
    });
    expect(saved.id).toBe(sampleArtifact.id);
    expect(saved.tenantId).toBe(sampleArtifact.tenantId);
    expect(saved.ownerId).toBe(sampleArtifact.ownerId);
    expect(saved.originatingChatId).toBe(sampleArtifact.originatingChatId);
    expect(saved.typeKey).toBe("slides");
    expect(saved.title).toBe("Q4 Board Review");
    expect(saved.currentRevisionNumber).toBe(2);
    expect(saved.publishedRevisionNumber).toBe(1);
    expect(saved.revisions).toHaveLength(2);
  });

  test("publishing updates only the published revision pointer and rejects missing revisions", () => {
    const saved = saveRevision(sampleArtifact, {
      content: { slides: ["Intro", "Summary"] },
      savedAt: "2026-12-20T10:05:00.000Z",
    });
    const published = publishRevision(saved);
    expect(published.publishedRevisionNumber).toBe(2);
    expect(published.id).toBe(sampleArtifact.id);
    expect(published.typeKey).toBe("slides");
    expect(() => publishRevision(saved, 99)).toThrow("Revision 99 does not exist on this Artifact.");
  });
});
