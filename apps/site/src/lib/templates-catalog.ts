import { CHOOSE_ONBOARDING_PATH } from "@acme/config";

type TemplateSlidePreview = {
  readonly index: number;
  readonly title: string;
  readonly caption: string;
  readonly imageUrl?: string | undefined;
};

export type StarterTemplateRecord = {
  readonly ownerType: "catalog" | "customer";
  readonly visibility: "public" | "private";
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly style: string;
  readonly useCase: string;
  readonly featured: boolean;
  readonly slides: readonly TemplateSlidePreview[];
};

export type TemplateQuery = {
  readonly search?: string | undefined;
  readonly category?: string | undefined;
  readonly style?: string | undefined;
  readonly useCase?: string | undefined;
};

export type TemplateFilterOptions = {
  readonly categories: readonly string[];
  readonly styles: readonly string[];
  readonly useCases: readonly string[];
};

/** Empty until Phase 10 ships the real starter template catalog. */
export const PRODUCTION_TEMPLATES: readonly StarterTemplateRecord[] = [];

function isPublicStarterTemplate(record: StarterTemplateRecord): boolean {
  return record.ownerType === "catalog" && record.visibility === "public";
}

function matchesFacet(value: string, filter: string | undefined): boolean {
  if (filter === undefined) return true;
  const normalized = filter.trim().toLowerCase();
  return normalized.length === 0 || value.toLowerCase() === normalized;
}

function matchesSearch(record: StarterTemplateRecord, search: string | undefined): boolean {
  if (search === undefined) return true;
  const needle = search.trim().toLowerCase();
  if (needle.length === 0) return true;
  const fields = [record.title, record.description, record.category, record.style, record.useCase];
  return fields.some((field) => field.toLowerCase().includes(needle));
}

export function filterPublicStarterTemplates(
  records: readonly StarterTemplateRecord[],
  query: TemplateQuery = {},
): StarterTemplateRecord[] {
  return records.filter(
    (record) =>
      isPublicStarterTemplate(record) &&
      matchesSearch(record, query.search) &&
      matchesFacet(record.category, query.category) &&
      matchesFacet(record.style, query.style) &&
      matchesFacet(record.useCase, query.useCase),
  );
}

function distinctSorted(values: readonly string[]): string[] {
  return [...new Set(values)].toSorted((left, right) => left.localeCompare(right));
}

export function availableTemplateFilters(records: readonly StarterTemplateRecord[]): TemplateFilterOptions {
  const publicTemplates = records.filter(isPublicStarterTemplate);
  return {
    categories: distinctSorted(publicTemplates.map((template) => template.category)),
    styles: distinctSorted(publicTemplates.map((template) => template.style)),
    useCases: distinctSorted(publicTemplates.map((template) => template.useCase)),
  };
}

export function clampSlideIndex(index: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  const maxIndex = Math.trunc(total) - 1;
  if (!Number.isFinite(index)) return 0;
  return Math.min(Math.max(Math.trunc(index), 0), maxIndex);
}

/** The workspace validates and remembers the public choice before opening sign-up. */
export function templateActionHref(slug: string, workspaceUrl: string): string {
  if (slug.trim().length === 0) {
    throw new RangeError("Template slug must not be empty.");
  }
  const url = new URL(CHOOSE_ONBOARDING_PATH, workspaceUrl);
  url.searchParams.set("template", slug);
  return url.href;
}

export function hasPublicTemplates(records: readonly StarterTemplateRecord[] = PRODUCTION_TEMPLATES): boolean {
  return filterPublicStarterTemplates(records).length > 0;
}
