import { expect, test } from "vitest";
import {
  availableTemplateFilters,
  clampSlideIndex,
  filterPublicStarterTemplates,
  hasPublicTemplates,
  PRODUCTION_TEMPLATES,
  templateActionHref,
  type StarterTemplateRecord,
} from "./templates-catalog.ts";

const TEST_TEMPLATES: readonly StarterTemplateRecord[] = [
  {
    ownerType: "catalog",
    visibility: "public",
    slug: "quarterly-review",
    title: "Quarterly Review",
    description: "Structured leadership update with clear metrics and next steps.",
    category: "Business",
    style: "Editorial",
    useCase: "Status update",
    featured: true,
    slides: [
      { index: 0, title: "Title", caption: "Deck cover" },
      { index: 1, title: "Highlights", caption: "Key outcomes" },
      { index: 2, title: "Plan", caption: "Next quarter" },
    ],
  },
  {
    ownerType: "catalog",
    visibility: "public",
    slug: "research-briefing",
    title: "Research Briefing",
    description: "Present findings, methodology, and open questions.",
    category: "Research",
    style: "Minimal",
    useCase: "Readout",
    featured: false,
    slides: [{ index: 0, title: "Overview", caption: "Summary slide" }],
  },
  {
    ownerType: "catalog",
    visibility: "private",
    slug: "internal-draft",
    title: "Internal Draft",
    description: "Unpublished Lectern starter template.",
    category: "SecretCategory",
    style: "SecretStyle",
    useCase: "SecretUseCase",
    featured: true,
    slides: [],
  },
  {
    ownerType: "customer",
    visibility: "public",
    slug: "customer-public-attempt",
    title: "Customer Deck Marked Public",
    description: "Customer template that must never appear publicly.",
    category: "CustomerCategory",
    style: "CustomerStyle",
    useCase: "CustomerUseCase",
    featured: true,
    slides: [],
  },
  {
    ownerType: "customer",
    visibility: "private",
    slug: "customer-private",
    title: "Customer Private Deck",
    description: "Private customer template.",
    category: "PrivateCustomer",
    style: "PrivateStyle",
    useCase: "PrivateUseCase",
    featured: false,
    slides: [],
  },
];

test("never exposes customer or private templates regardless of search or filters", () => {
  expect(filterPublicStarterTemplates(TEST_TEMPLATES).map((item) => item.slug)).toEqual([
    "quarterly-review",
    "research-briefing",
  ]);
  expect(filterPublicStarterTemplates(TEST_TEMPLATES, { search: "customer" })).toEqual([]);
  expect(filterPublicStarterTemplates(TEST_TEMPLATES, { category: "SecretCategory" })).toEqual([]);
  expect(filterPublicStarterTemplates(TEST_TEMPLATES, { style: "CustomerStyle" })).toEqual([]);
  expect(filterPublicStarterTemplates(TEST_TEMPLATES, { useCase: "PrivateUseCase" })).toEqual([]);
  expect(availableTemplateFilters(TEST_TEMPLATES)).toEqual({
    categories: ["Business", "Research"],
    styles: ["Editorial", "Minimal"],
    useCases: ["Readout", "Status update"],
  });
});

test("supports case-insensitive search and facet filter combinations", () => {
  expect(filterPublicStarterTemplates(TEST_TEMPLATES, { search: "FINDINGS" }).map((t) => t.slug)).toEqual([
    "research-briefing",
  ]);
  expect(
    filterPublicStarterTemplates(TEST_TEMPLATES, {
      category: "business",
      style: "EDITORIAL",
      useCase: "status update",
    }).map((t) => t.slug),
  ).toEqual(["quarterly-review"]);
  expect(
    filterPublicStarterTemplates(TEST_TEMPLATES, {
      category: "Business",
      style: "Minimal",
    }),
  ).toEqual([]);
});

test("clamps slide preview indices safely across boundaries", () => {
  expect(clampSlideIndex(-2, 3)).toBe(0);
  expect(clampSlideIndex(0, 3)).toBe(0);
  expect(clampSlideIndex(1.9, 3)).toBe(1);
  expect(clampSlideIndex(5, 3)).toBe(2);
  expect(clampSlideIndex(Number.NaN, 3)).toBe(0);
  expect(clampSlideIndex(2, 0)).toBe(0);
  expect(clampSlideIndex(1, -4)).toBe(0);
});

test("keeps production template catalog empty and hidden and points action URLs to workspace sign-up", () => {
  expect(PRODUCTION_TEMPLATES).toEqual([]);
  expect(hasPublicTemplates()).toBe(false);
  expect(hasPublicTemplates(TEST_TEMPLATES)).toBe(true);
  expect(templateActionHref("quarterly-review", "https://app.lectern.example")).toBe(
    "https://app.lectern.example/onboarding/choose?template=quarterly-review",
  );
  expect(() => templateActionHref("   ", "https://app.lectern.example")).toThrow(RangeError);
});
