import { artifactIdSchema, tenantIdSchema, userIdSchema } from "@acme/ids";
import { expect, test } from "vitest";
import { artifactSchema, publishingModeSchema } from "../../index.ts";

const base = {
  id: artifactIdSchema.parse("01945c10-0000-7000-8000-000000000201"),
  tenantId: tenantIdSchema.parse("01945c10-0000-7000-8000-000000000202"),
  ownerId: userIdSchema.parse("01945c10-0000-7000-8000-000000000203"),
  originatingChatId: "chat-002",
  typeKey: "slides",
  title: "Deck",
  publishingMode: "manual",
  publishedRevisionNumber: null,
};

const firstRevision = { number: 1, savedAt: "2026-12-20T10:00:00.000Z", content: {} };
const thirdRevision = { number: 3, savedAt: "2026-12-20T10:02:00.000Z", content: {} };

function issuesOf(input: unknown) {
  const result = artifactSchema.safeParse(input);
  if (result.success) return [];
  return result.error.issues.map((issue) => ({ code: issue.code, path: issue.path, message: issue.message }));
}

test("accepts both publishing modes and rejects unknown modes", () => {
  expect(publishingModeSchema.parse("manual")).toBe("manual");
  expect(publishingModeSchema.parse("live-updates")).toBe("live-updates");
  expect(publishingModeSchema.safeParse("live").success).toBe(false);
  expect(publishingModeSchema.safeParse("").success).toBe(false);
});

test("accepts valid artifacts with multiple revisions and null or existing publication", () => {
  const multiple = artifactSchema.safeParse({
    ...base,
    currentRevisionNumber: 3,
    revisions: [firstRevision, thirdRevision],
  });
  expect(multiple.success).toBe(true);
  expect(multiple.success ? multiple.data.revisions.map((revision) => revision.number) : []).toEqual([1, 3]);
  const published = artifactSchema.safeParse({
    ...base,
    currentRevisionNumber: 1,
    publishedRevisionNumber: 1,
    revisions: [firstRevision],
  });
  expect(published.success).toBe(true);
});

test("reports duplicate revision numbers with exact issue details", () => {
  expect(
    issuesOf({
      ...base,
      currentRevisionNumber: 1,
      revisions: [firstRevision, { ...firstRevision, savedAt: "2026-12-20T10:01:00.000Z" }],
    }),
  ).toEqual([{ code: "custom", path: ["revisions"], message: "Revision numbers must be unique." }]);
});

test("reports mismatched current revision numbers including non-latest unique revisions", () => {
  expect(issuesOf({ ...base, currentRevisionNumber: 3, revisions: [firstRevision] })).toEqual([
    {
      code: "custom",
      path: ["currentRevisionNumber"],
      message: "currentRevisionNumber must match the latest saved revision.",
    },
  ]);
  expect(issuesOf({ ...base, currentRevisionNumber: 1, revisions: [firstRevision, thirdRevision] })).toEqual([
    {
      code: "custom",
      path: ["currentRevisionNumber"],
      message: "currentRevisionNumber must match the latest saved revision.",
    },
  ]);
});

test("reports published revisions that are missing from the revision list", () => {
  expect(
    issuesOf({ ...base, currentRevisionNumber: 1, publishedRevisionNumber: 2, revisions: [firstRevision] }),
  ).toEqual([
    {
      code: "custom",
      path: ["publishedRevisionNumber"],
      message: "publishedRevisionNumber must reference an existing revision.",
    },
  ]);
});
