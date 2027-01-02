import { APP_ROUTES } from "@acme/config";

export type ExampleCategory = "business-pitch" | "education" | "research" | "sales" | "report" | "personal";

export type ExampleCategoryOption = {
  readonly key: ExampleCategory;
  readonly label: string;
};

export const EXAMPLE_CATEGORIES: readonly ExampleCategoryOption[] = [
  { key: "business-pitch", label: "Business pitch" },
  { key: "education", label: "Education" },
  { key: "research", label: "Research" },
  { key: "sales", label: "Sales" },
  { key: "report", label: "Report" },
  { key: "personal", label: "Personal" },
];

type ExampleSlidePreview = {
  readonly index: number;
  readonly title: string;
  readonly caption: string;
  readonly imageUrl?: string | undefined;
};

export type ExampleRecord = {
  readonly slug: string;
  readonly title: string;
  readonly category: ExampleCategory;
  readonly summary: string;
  readonly briefDraft: string;
  readonly slides: readonly ExampleSlidePreview[];
};

export type ExampleSelectionResult =
  | { readonly found: true; readonly example: ExampleRecord }
  | { readonly found: false; readonly message: string };

/** Empty until real Lectern example decks are published. */
export const PRODUCTION_EXAMPLES: readonly ExampleRecord[] = [];

export const MISSING_EXAMPLE_MESSAGE =
  "This example could not be found or has been removed. Choose another example from the gallery.";

export function resolveExampleSelection(records: readonly ExampleRecord[], slug: string): ExampleSelectionResult {
  const normalized = slug.trim();
  if (normalized.length === 0) {
    return { found: false, message: MISSING_EXAMPLE_MESSAGE };
  }
  const match = records.find((record) => record.slug === normalized);
  if (!match) {
    return { found: false, message: MISSING_EXAMPLE_MESSAGE };
  }
  return { found: true, example: match };
}

/** Single action URL seam so Phase 8 Ticket 02 can switch to the workspace choice handoff route. */
export function exampleActionHref(slug: string, workspaceUrl: string): string {
  if (slug.trim().length === 0) {
    throw new RangeError("Example slug must not be empty.");
  }
  return new URL(APP_ROUTES.signUp, workspaceUrl).href;
}

export function hasPublicExamples(records: readonly ExampleRecord[] = PRODUCTION_EXAMPLES): boolean {
  return records.length > 0;
}
