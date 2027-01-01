import type { ProductSettings } from "@acme/config";

export type LegalPageSlug = "terms" | "privacy" | "refunds";

export type LegalPageDefinition = {
  readonly slug: LegalPageSlug;
  readonly href: `/legal/${LegalPageSlug}`;
  readonly title: string;
  readonly description: string;
  readonly approved: boolean;
  readonly effectiveDate: string | null;
};

const LEGAL_PAGES_BY_SLUG: Record<LegalPageSlug, LegalPageDefinition> = {
  terms: {
    slug: "terms",
    href: "/legal/terms",
    title: "Terms of Service",
    description: "Terms of Service publication status and accepted version.",
    approved: false,
    effectiveDate: null,
  },
  privacy: {
    slug: "privacy",
    href: "/legal/privacy",
    title: "Privacy Policy",
    description: "Privacy Policy publication status and accepted version.",
    approved: false,
    effectiveDate: null,
  },
  refunds: {
    slug: "refunds",
    href: "/legal/refunds",
    title: "Refund Policy",
    description: "Refund Policy publication status and accepted version.",
    approved: false,
    effectiveDate: null,
  },
};

export const LEGAL_PAGES: readonly LegalPageDefinition[] = Object.values(LEGAL_PAGES_BY_SLUG);

export function getLegalPage(slug: LegalPageSlug): LegalPageDefinition {
  return LEGAL_PAGES_BY_SLUG[slug];
}

export function resolveLegalVersion(settings: Pick<ProductSettings, "termsVersion">): string | null {
  const version = settings.termsVersion?.trim();
  return version && version.length > 0 ? version : null;
}

export function approvedLegalHrefs(): ReadonlySet<string> {
  return new Set(LEGAL_PAGES.filter((page) => page.approved).map((page) => page.href));
}

export const LEGAL_PAGE_COPY = {
  versionLabel: "Version",
  versionFallback: "Not yet published",
  effectiveDateLabel: "Effective date",
  effectiveDateFallback: "Pending approval",
  unpublishedNotice:
    "This document has not been published yet. Approved text will appear here before public launch.",
} as const;

export function legalRobotsMeta(page: LegalPageDefinition): string | undefined {
  return page.approved ? undefined : "noindex, nofollow";
}
