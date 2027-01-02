import { z } from "zod";
import marketingDefaults from "../defaults/marketing.json" with { type: "json" };
import { safeTextSchema } from "./content-copy.ts";
import { APP_ROUTES } from "./routes.ts";

const pageSchema = z.enum([
  APP_ROUTES.home,
  APP_ROUTES.help,
  "/features",
  "/templates",
  "/examples",
  "/pricing",
  "/contact",
  "/changelog",
  "/legal/terms",
  "/legal/privacy",
  "/legal/refunds",
]);
const targetSchema = z.union([
  pageSchema,
  z.enum(["/#how-it-works", "/status", APP_ROUTES.signIn, APP_ROUTES.signUp, APP_ROUTES.workspace]),
]);
const keySchema = z
  .string()
  .max(64)
  .regex(/^[a-z][a-z0-9-]*$/u);
const label = safeTextSchema(80);
const placement = { position: z.int().min(1).max(100), visible: z.boolean() };
const link = z.strictObject({ label, href: targetSchema });
const menu = z.strictObject({ ...link.shape, visible: z.boolean() });
const group = z.strictObject({ label, items: z.array(menu).max(12), ...placement });
const headerItem = z.union([link.extend(placement), group]);
const httpsUrl = z
  .url({ protocol: /^https$/u })
  .max(2048)
  .refine((value) => {
    const url = URL.parse(value);
    return url !== null && !url.username && !url.password;
  }, "Use an HTTPS URL without credentials.");
const artworkUrl = z
  .union([
    z
      .string()
      .max(2048)
      .regex(/^\/(?!\/)[\w./-]+$/u),
    httpsUrl,
  ])
  .refine((value) => {
    const url = URL.parse(value, "https://site.invalid");
    return url !== null && /\.(avif|gif|jpe?g|png|webp)$/iu.test(url.pathname);
  }, "Use a site path or HTTPS URL for a raster image.");

function distinct<T>(items: readonly T[], key: (item: T) => string | number): boolean {
  return new Set(items.map(key)).size === items.length;
}

const hasDistinctPositions = (items: readonly { position: number }[]) => distinct(items, (item) => item.position);
const positionMessage = "Each item must have a different position.";
const featuredKeys = z
  .array(keySchema)
  .max(24)
  .refine((keys) => new Set(keys).size === keys.length);
const section = z.strictObject({
  key: z.enum([
    "hero",
    "walkthrough",
    "how-it-works",
    "capabilities",
    "templates",
    "examples",
    "pricing",
    "faq",
    "signup",
    "footer",
  ]),
  headline: safeTextSchema(120),
  body: safeTextSchema(400).optional(),
  action: link.optional(),
  ...placement,
});

export const marketingSettingsSchema = z.strictObject({
  rememberedChoicesTtlMs: z.int().min(60_000).max(604_800_000).default(marketingDefaults.rememberedChoicesTtlMs),
  sections: z
    .array(section)
    .max(10)
    .refine(hasDistinctPositions, positionMessage)
    .refine((items) => distinct(items, (item) => item.key), "Section keys must be unique."),
  header: z.array(headerItem).max(12).refine(hasDistinctPositions, positionMessage),
  footer: z.array(group).max(4).refine(hasDistinctPositions, positionMessage),
  socialLinks: z.array(z.strictObject({ label, href: httpsUrl })).max(8),
  serviceStatusUrl: httpsUrl.nullable(),
  copyright: safeTextSchema(120),
  featuredTemplates: featuredKeys,
  featuredExamples: featuredKeys,
  artwork: z.strictObject({ src: artworkUrl, alt: safeTextSchema(160) }).nullable(),
  motionPreset: z.enum(["story", "still"]),
  onboardingGuidance: z.array(z.strictObject({ heading: label, body: safeTextSchema(400) })).max(12),
  defaultBillingInterval: z.enum(["monthly", "annual"]),
  recommendedPlan: keySchema.nullable(),
  countries: z
    .array(z.string().regex(/^[A-Z]{2}$/u))
    .max(249)
    .refine((codes) => new Set(codes).size === codes.length, "Country codes must be unique."),
  searchMetadata: z
    .array(
      z.strictObject({
        page: pageSchema,
        title: label,
        description: safeTextSchema(240),
        socialImage: artworkUrl.optional(),
      }),
    )
    .max(pageSchema.options.length)
    .refine((items) => distinct(items, (item) => item.page), "Each page can have one metadata entry."),
  storyLabel: label,
  storyCopy: z.strictObject({
    outline: safeTextSchema(400),
    slides: safeTextSchema(400),
    room: safeTextSchema(400),
    files: safeTextSchema(400),
  }),
  invitationNotice: safeTextSchema(240),
});

export const marketingOverridesSchema = marketingSettingsSchema.partial();
export type MarketingSettings = z.infer<typeof marketingSettingsSchema>;
export const defaultMarketingSettings: MarketingSettings = marketingSettingsSchema.parse(marketingDefaults, {
  jitless: true,
});

const visibleInOrder = <T extends { visible: boolean; position: number }>(items: readonly T[]) =>
  items.filter((item) => item.visible).sort((left, right) => left.position - right.position);

export function visibleMarketingContent(marketing: MarketingSettings): MarketingSettings {
  function visibleGroup<T extends { items: z.infer<typeof menu>[] }>(item: T) {
    return {
      ...item,
      items: item.items.filter(
        ({ href, visible }) => visible && (href !== "/status" || marketing.serviceStatusUrl !== null),
      ),
    };
  }
  return {
    ...marketing,
    sections: visibleInOrder(marketing.sections),
    header: visibleInOrder(marketing.header)
      .map((item) => ("items" in item ? visibleGroup(item) : item))
      .filter((item) => !("items" in item) || item.items.length > 0),
    footer: visibleInOrder(marketing.footer)
      .map(visibleGroup)
      .filter((group) => group.items.length > 0),
  };
}
