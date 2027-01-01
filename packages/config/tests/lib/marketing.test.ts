import {
  billingCatalogFor,
  defaultProductSettings,
  marketingSettingsFor,
  productSettingsSchema,
  projectPublicContent,
  publicContentSchema,
} from "../../index.ts";
import { expect, test } from "vitest";

test("accepts a published marketing setting for the monthly or annual pricing display", () => {
  const marketing = {
    defaultBillingInterval: "annual",
    recommendedPlan: "plus",
    supportEmail: "help@example.test",
  };
  expect(productSettingsSchema.parse({ ...defaultProductSettings, marketing })).toMatchObject({ marketing });
});

test("uses the approved navigation order and monthly pricing on older versions", () => {
  const defaults = marketingSettingsFor(defaultProductSettings);
  expect(defaults.header.map(({ label }) => label)).toEqual([
    "Lectern",
    "Product",
    "Templates",
    "Pricing",
    "Resources",
    "Sign in",
    "Get started",
  ]);
  expect(defaults.footer.map(({ label }) => label)).toEqual(["Product", "Resources", "Company", "Legal"]);
  expect(defaults.defaultBillingInterval).toBe("monthly");
  expect(defaults.sections[0]?.headline).toBe("Write one paragraph. Leave with the deck.");
});

test.each([
  { invitationNotice: "<script>alert(1)</script>" },
  { invitationNotice: "a".repeat(241) },
  { artwork: { src: "javascript:alert(1)", alt: "Cover" } },
  { header: [{ label: "Missing", href: "/unknown", position: 1, visible: true }] },
  {
    header: [
      { label: "Home", href: "/", position: 1, visible: true },
      { label: "Help", href: "/help", position: 1, visible: true },
    ],
  },
  { recommendedPlan: "unknown" },
  { supportEmail: "not-an-email" },
])("refuses invalid marketing settings %j", (marketing) => {
  const settings = { ...defaultProductSettings, billing: billingCatalogFor(defaultProductSettings), marketing };
  expect(productSettingsSchema.safeParse(settings).success).toBe(false);
});

test("delivers visible entries in position order and drops groups without visible links", () => {
  const settings = productSettingsSchema.parse({
    ...defaultProductSettings,
    marketing: {
      header: [
        { label: "Help", href: "/help", position: 3, visible: true },
        { label: "Product", position: 2, visible: true, items: [] },
        { label: "Home", href: "/", position: 1, visible: true },
      ],
    },
  });
  const content = publicContentSchema.parse(projectPublicContent(settings));
  expect(content.marketing?.header.map(({ label }) => label)).toEqual(["Home", "Help"]);
  expect(content.marketing?.footer.map(({ label }) => label)).toEqual(["Product", "Resources", "Company"]);
});
