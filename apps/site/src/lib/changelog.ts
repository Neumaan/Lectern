import { z } from "zod";
import rawEntries from "../content/changelog/entries.json" with { type: "json" };

const CHANGELOG_TYPES = ["feature", "improvement", "fix"] as const;
type ChangelogEntryType = (typeof CHANGELOG_TYPES)[number];

export const CHANGELOG_TYPE_LABELS: Readonly<Record<ChangelogEntryType, string>> = {
  feature: "Feature",
  improvement: "Improvement",
  fix: "Fix",
};

export const CHANGELOG_PATH = "/changelog";
export function changelogHead(published: boolean) {
  return published ? [] : [{ tag: "meta" as const, attrs: { name: "robots", content: "noindex, nofollow" } }];
}

const SAFE_TEXT_PATTERN = /^[^<>]+$/u;
const SLUG_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/u;

const safeText = (maxLength: number) =>
  z.string().trim().min(1).max(maxLength).regex(SAFE_TEXT_PATTERN, "Must not contain HTML angle brackets.");

const changelogEntrySchema = z.strictObject({
  date: z.iso.date(),
  type: z.enum(CHANGELOG_TYPES),
  summary: safeText(240),
  title: safeText(100).optional(),
  id: z.string().regex(SLUG_ID_PATTERN).optional(),
});

const changelogEntriesSchema = z.array(changelogEntrySchema);

type ChangelogEntry = z.infer<typeof changelogEntrySchema>;

export function changelogPageCopy(appName: string) {
  const lead = `What changed in ${appName}, newest first.`;
  return {
    title: "Changelog",
    description: lead,
    lead,
    emptyMessage: "No changelog entries have been published yet.",
    emptyLinksLabel: "Explore other pages",
    entriesLabel: "Published updates",
  };
}

function compareStrings(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function compareEntries(left: ChangelogEntry, right: ChangelogEntry): number {
  const byDateDesc = compareStrings(right.date, left.date);
  if (byDateDesc !== 0) return byDateDesc;
  return compareStrings(left.title ?? left.summary, right.title ?? right.summary);
}

export function parseChangelogEntries(raw: unknown): ChangelogEntry[] {
  return changelogEntriesSchema.parse(raw).toSorted(compareEntries);
}

export const changelogEntries: readonly ChangelogEntry[] = parseChangelogEntries(rawEntries);
export const hasChangelogEntries = changelogEntries.length > 0;
