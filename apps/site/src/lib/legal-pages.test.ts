import { defaultProductSettings, productSettingsSchema } from "@acme/config";
import { expect, test } from "vitest";
import {
  approvedLegalHrefs,
  getLegalPage,
  LEGAL_PAGES,
  legalRobotsMeta,
  resolveLegalVersion,
} from "./legal-pages.ts";

test("defines terms, privacy and refunds pages with exact /legal/* routes", () => {
  expect(LEGAL_PAGES.map(({ slug, href, title }) => ({ slug, href, title }))).toEqual([
    { slug: "terms", href: "/legal/terms", title: "Terms of Service" },
    { slug: "privacy", href: "/legal/privacy", title: "Privacy Policy" },
    { slug: "refunds", href: "/legal/refunds", title: "Refund Policy" },
  ]);
  expect(getLegalPage("terms").href).toBe("/legal/terms");
  expect(getLegalPage("privacy").href).toBe("/legal/privacy");
  expect(getLegalPage("refunds").href).toBe("/legal/refunds");
});

test("keeps all legal pages unapproved, undated and excluded from menus, sitemaps and indexing", () => {
  for (const page of LEGAL_PAGES) {
    expect(page.approved).toBe(false);
    expect(page.effectiveDate).toBeNull();
    expect(legalRobotsMeta(page)).toBe("noindex, nofollow");
  }
  expect(approvedLegalHrefs().size).toBe(0);
  expect(legalRobotsMeta({ ...getLegalPage("terms"), approved: true })).toBeUndefined();
});

test("resolves the configured termsVersion or null when unset", () => {
  expect(resolveLegalVersion({ termsVersion: "2027-01-01" })).toBe("2027-01-01");
  expect(resolveLegalVersion({ termsVersion: "  2027-01-01  " })).toBe("2027-01-01");
  expect(resolveLegalVersion({ termsVersion: undefined })).toBeNull();
  expect(resolveLegalVersion({ termsVersion: "   " })).toBeNull();
});

test("matches productSettingsSchema termsVersion normalization used at account provisioning", () => {
  expect(resolveLegalVersion(defaultProductSettings)).toBeNull();
  const parsed = productSettingsSchema.parse({
    ...defaultProductSettings,
    termsVersion: "  2027-01-01  ",
  });
  expect(parsed.termsVersion).toBe("2027-01-01");
  expect(resolveLegalVersion(parsed)).toBe(parsed.termsVersion);
  expect(productSettingsSchema.safeParse({ ...defaultProductSettings, termsVersion: "   " }).success).toBe(false);
});
