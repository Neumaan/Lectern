import { expect, test } from "vitest";
import { changelogHead, changelogPageCopy, parseChangelogEntries } from "./changelog.ts";

const entry = { date: "2027-01-10", type: "fix", summary: "Updated slide navigation." };

test("only empty changelogs request no indexing", () => {
  expect(changelogHead(false)).toEqual([{ tag: "meta", attrs: { name: "robots", content: "noindex, nofollow" } }]);
  expect(changelogHead(true)).toEqual([]);
});

test("uses the configured app name in the changelog introduction", () => {
  expect(changelogPageCopy("Slides").lead).toBe("What changed in Slides, newest first.");
});

test("accepts no entries and orders published entries newest first, then by title or summary", () => {
  expect(parseChangelogEntries([])).toEqual([]);
  const parsed = parseChangelogEntries([
    { ...entry, summary: "Zulu" },
    { ...entry, type: "feature", title: "  Alpha  " },
    { ...entry, type: "improvement", summary: " Beta " },
    { ...entry, date: "2028-02-29", summary: "Newest" },
  ]);
  expect(parsed.map(({ title, summary }) => title ?? summary)).toEqual(["Newest", "Alpha", "Beta", "Zulu"]);
});

test.each([
  ["date", { ...entry, date: undefined }],
  ["date", { ...entry, date: "2027-02-29" }],
  ["date", { ...entry, date: "2027-1-10" }],
  ["type", { ...entry, type: undefined }],
  ["type", { ...entry, type: "breaking" }],
  ["summary", { ...entry, summary: undefined }],
  ["summary", { ...entry, summary: " " }],
  ["summary", { ...entry, summary: "x".repeat(241) }],
  ["summary", { ...entry, summary: "<b>Invalid</b>" }],
  ["title", { ...entry, title: "<b>Invalid</b>" }],
  ["title", { ...entry, title: "x".repeat(101) }],
  ["id", { ...entry, id: "-bad" }],
  ["id", { ...entry, id: "a".repeat(65) }],
  ["extra", { ...entry, extra: true }],
])("rejects an invalid %s field", (field, invalid) => {
  expect(() => parseChangelogEntries([invalid])).toThrow(field);
});

test("rejects non-array content and non-object entries", () => {
  expect(() => parseChangelogEntries({})).toThrow(/expected array/iu);
  expect(() => parseChangelogEntries([null])).toThrow(/expected object/iu);
});
