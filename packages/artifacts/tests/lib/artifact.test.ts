import { artifactIdSchema, tenantIdSchema, userIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { artifactSchema } from "../../index.ts";

test("rejects unknown extra fields on artifactSchema", () => {
  const result = artifactSchema.safeParse({
    id: artifactIdSchema.parse("01945c10-0000-7000-8000-000000000101"),
    tenantId: tenantIdSchema.parse("01945c10-0000-7000-8000-000000000102"),
    ownerId: userIdSchema.parse("01945c10-0000-7000-8000-000000000103"),
    originatingChatId: "chat-001",
    typeKey: "slides",
    title: "Deck",
    publishingMode: "manual",
    currentRevisionNumber: 1,
    publishedRevisionNumber: null,
    revisions: [{ number: 1, savedAt: "2026-12-20T10:00:00.000Z", content: {} }],
    unexpected: true,
  });
  expect(result.success).toBe(false);
});

test("rejects duplicate, mismatched current, and missing published revision numbers", () => {
  const base = {
    id: artifactIdSchema.parse("01945c10-0000-7000-8000-000000000101"),
    tenantId: tenantIdSchema.parse("01945c10-0000-7000-8000-000000000102"),
    ownerId: userIdSchema.parse("01945c10-0000-7000-8000-000000000103"),
    originatingChatId: "chat-001",
    typeKey: "slides",
    title: "Deck",
    publishingMode: "manual",
  };
  expect(
    artifactSchema.safeParse({
      ...base,
      currentRevisionNumber: 1,
      publishedRevisionNumber: null,
      revisions: [
        { number: 1, savedAt: "2026-12-20T10:00:00.000Z", content: {} },
        { number: 1, savedAt: "2026-12-20T10:01:00.000Z", content: {} },
      ],
    }).success,
  ).toBe(false);
  expect(
    artifactSchema.safeParse({
      ...base,
      currentRevisionNumber: 3,
      publishedRevisionNumber: null,
      revisions: [{ number: 1, savedAt: "2026-12-20T10:00:00.000Z", content: {} }],
    }).success,
  ).toBe(false);
  expect(
    artifactSchema.safeParse({
      ...base,
      currentRevisionNumber: 1,
      publishedRevisionNumber: 2,
      revisions: [{ number: 1, savedAt: "2026-12-20T10:00:00.000Z", content: {} }],
    }).success,
  ).toBe(false);
});
