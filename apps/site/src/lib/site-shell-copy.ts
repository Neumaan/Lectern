/**
 * Copy, attribute tokens, and pure view-model helpers for SiteHeader, SiteFooter, and SiteLayout.
 * Keeps all string literals out of `.astro` templates so `template-copy.test.ts` stays clean.
 */

import { APP_ROUTES, defaultProductSettings, marketingSettingsFor } from "@acme/config";
import { SAMPLE_SLIDES, type SampleSlide } from "./sample-deck.ts";

export type SiteMarketingSettings = ReturnType<typeof marketingSettingsFor>;
type SiteHeaderItem = SiteMarketingSettings["header"][number];

export const STATUS_HREF = "/status";
const FOOTER_SECTION_KEY = "footer";
export const BOOKLET_TURN_HEADING = "Your turn.";
export const SERVICE_STATUS_LABEL = "Service status";
export const LIGHT_MODE_LABEL = "Light mode";
const HOME_ARIA_SUFFIX = "home";
export const STORY_NAV_LABEL = "How a deck is made";
export const MENU_LABEL = "Menu";
export const CLOSE_MENU_LABEL = "Close menu";
export const MENU_LINKS_LABEL = "Menu links";
export const MENU_HASPOPUP = "dialog";
export const MENU_DIALOG_ID = "site-menu-dialog";
export const DEFAULT_FOOTER_HEADLINE = "Start with a paragraph.";
export const SIGN_IN_UI_KEY = "siteSignIn";
const GET_STARTED_UI_KEY = "siteGetStarted";
export const HEADER_GROUP_KIND = "group";

const WORKSPACE_PATHS: ReadonlySet<string> = new Set([APP_ROUTES.signIn, APP_ROUTES.signUp, APP_ROUTES.workspace]);

function visibleInOrder<T extends { readonly visible: boolean; readonly position: number }>(
  items: readonly T[],
): T[] {
  return items.filter((item) => item.visible).sort((left, right) => left.position - right.position);
}

function filterGroupItems<T extends { readonly href: string; readonly visible: boolean }>(
  items: readonly T[],
  serviceStatusUrl: string | null,
): T[] {
  return items.filter((item) => item.visible && (item.href !== STATUS_HREF || serviceStatusUrl !== null));
}

/** Projects marketing settings to visible, position-sorted sections, header items, and footer groups. */
function visibleSiteMarketing(marketing: SiteMarketingSettings): SiteMarketingSettings {
  const header = visibleInOrder(marketing.header)
    .map((item) =>
      "items" in item ? { ...item, items: filterGroupItems(item.items, marketing.serviceStatusUrl) } : item,
    )
    .filter((item) => !("items" in item) || item.items.length > 0);
  const footer = visibleInOrder(marketing.footer)
    .map((group) => ({ ...group, items: filterGroupItems(group.items, marketing.serviceStatusUrl) }))
    .filter((group) => group.items.length > 0);
  return { ...marketing, sections: visibleInOrder(marketing.sections), header, footer };
}

/** Returns the default visible marketing configuration derived from `@acme/config`. */
export function defaultVisibleMarketing(): SiteMarketingSettings {
  return visibleSiteMarketing(marketingSettingsFor(defaultProductSettings));
}

/** Resolves a marketing link href against the service status URL and workspace origin. */
export function resolveMarketingHref(href: string, workspaceUrl: string, serviceStatusUrl: string | null): string {
  if (href === STATUS_HREF && serviceStatusUrl) return serviceStatusUrl;
  if (WORKSPACE_PATHS.has(href)) return new URL(href, workspaceUrl).href;
  return href;
}

/** Resolves the footer headline from visible marketing sections. */
export function resolveFooterHeadline(marketing: Pick<SiteMarketingSettings, "sections">): string {
  return (
    marketing.sections.find((section) => section.key === FOOTER_SECTION_KEY)?.headline ?? DEFAULT_FOOTER_HEADLINE
  );
}

/** Resolves the footer primary CTA based on whether sign-up is visible in the header. */
export function resolveFooterPrimaryAction(options: {
  readonly header: SiteMarketingSettings["header"];
  readonly workspaceUrl: string;
  readonly getStartedLabel: string;
  readonly signInLabel: string;
}): { readonly label: string; readonly href: string } {
  const signUpVisible = options.header.some(
    (item) => "href" in item && item.href === APP_ROUTES.signUp && item.visible,
  );
  return signUpVisible
    ? { label: options.getStartedLabel, href: new URL(APP_ROUTES.signUp, options.workspaceUrl).href }
    : { label: options.signInLabel, href: new URL(APP_ROUTES.signIn, options.workspaceUrl).href };
}

export interface ResolvedFooterGroup {
  readonly label: string;
  readonly slide: SampleSlide | undefined;
  readonly items: readonly { readonly label: string; readonly href: string }[];
}

/** Filters and resolves footer groups for rendering in the booklet panels. */
export function resolveFooterGroups(options: {
  readonly footerGroups: SiteMarketingSettings["footer"];
  readonly serviceStatusUrl: string | null;
  readonly workspaceUrl: string;
}): { readonly groups: readonly ResolvedFooterGroup[]; readonly panelCount: number } {
  const groups = options.footerGroups
    .map((group, idx) => ({
      label: group.label,
      slide: SAMPLE_SLIDES[(idx + 1) % SAMPLE_SLIDES.length],
      items: filterGroupItems(group.items, options.serviceStatusUrl).map((item) => ({
        label: item.label,
        href: resolveMarketingHref(item.href, options.workspaceUrl, options.serviceStatusUrl),
      })),
    }))
    .filter((group) => group.items.length > 0);
  return { groups, panelCount: 1 + groups.length };
}

export function bookletStyle(panelCount: number): string {
  return `--fold: 0; --panel-count: ${panelCount}`;
}

export function homeAriaLabel(brandLabel: string): string {
  return `${brandLabel} ${HOME_ARIA_SUFFIX}`;
}

export function dropdownPanelId(index: number): string {
  return `site-nav-dropdown-${index}`;
}

export function booleanAttr(value: boolean): "true" | "false" {
  return value ? "true" : "false";
}

export function ariaCurrentPage(isActive: boolean): "page" | undefined {
  return isActive ? "page" : undefined;
}

interface ResolvedHeaderLink {
  readonly kind: "link";
  readonly label: string;
  readonly href: string;
  readonly ariaCurrent: "page" | undefined;
}

interface ResolvedHeaderGroup {
  readonly kind: "group";
  readonly label: string;
  readonly panelId: string;
  readonly items: readonly {
    readonly label: string;
    readonly href: string;
    readonly ariaCurrent: "page" | undefined;
  }[];
}

type ResolvedHeaderEntry = ResolvedHeaderLink | ResolvedHeaderGroup;

export interface HeaderModelInput {
  readonly headerItems: SiteMarketingSettings["header"];
  readonly workspaceUrl: string;
  readonly serviceStatusUrl: string | null;
  readonly appName: string;
  readonly signInLabel: string;
  readonly getStartedLabel: string;
  readonly currentPath: string;
  readonly showStorySteps: boolean;
}

export interface HeaderModel {
  readonly brandLabel: string;
  readonly homeAriaLabel: string;
  readonly hasStoryStepsAttr: "true" | "false";
  readonly navItems: readonly ResolvedHeaderEntry[];
  readonly mobileLinks: readonly { readonly label: string; readonly href: string }[];
  readonly signInAction: { readonly label: string; readonly href: string } | undefined;
  readonly primaryAction: { readonly label: string; readonly href: string; readonly uiKey: string };
  readonly dropdownPreviews: readonly SampleSlide[];
  readonly dropdownPreviewClass: string;
  readonly menuPreviewClass: string;
}

function findHeaderLink(items: SiteMarketingSettings["header"], targetHref: string) {
  return items.find((item) => "href" in item && item.href === targetHref);
}

function isNavItem(item: SiteHeaderItem): boolean {
  if ("items" in item) return item.items.length > 0;
  return (
    item.href !== APP_ROUTES.home &&
    item.href !== APP_ROUTES.signIn &&
    item.href !== APP_ROUTES.signUp &&
    item.href !== APP_ROUTES.workspace
  );
}

function mapNavEntry(
  item: SiteHeaderItem,
  idx: number,
  options: {
    readonly normalizedCurrent: string;
    readonly workspaceUrl: string;
    readonly serviceStatusUrl: string | null;
  },
): ResolvedHeaderEntry {
  const resolve = (href: string) => resolveMarketingHref(href, options.workspaceUrl, options.serviceStatusUrl);
  if ("items" in item) {
    return {
      kind: HEADER_GROUP_KIND,
      label: item.label,
      panelId: dropdownPanelId(idx),
      items: item.items.map((sub) => ({
        label: sub.label,
        href: resolve(sub.href),
        ariaCurrent: ariaCurrentPage(options.normalizedCurrent === sub.href),
      })),
    };
  }
  return {
    kind: "link",
    label: item.label,
    href: resolve(item.href),
    ariaCurrent: ariaCurrentPage(options.normalizedCurrent === item.href),
  };
}

function collectMobileLinks(
  navItems: readonly ResolvedHeaderEntry[],
  extras: readonly ({ readonly label: string; readonly href: string } | undefined)[],
): { label: string; href: string }[] {
  const links: { label: string; href: string }[] = [];
  for (const entry of navItems) {
    if (entry.kind === HEADER_GROUP_KIND) {
      for (const sub of entry.items) links.push({ label: sub.label, href: sub.href });
    } else {
      links.push({ label: entry.label, href: entry.href });
    }
  }
  for (const extra of extras) {
    if (extra) links.push({ label: extra.label, href: extra.href });
  }
  return links;
}

function resolveHeaderActions(
  headerItems: SiteMarketingSettings["header"],
  resolve: (href: string) => string,
  fallbackSignInLabel: string,
) {
  const signInItem = findHeaderLink(headerItems, APP_ROUTES.signIn);
  const signUpItem = findHeaderLink(headerItems, APP_ROUTES.signUp);
  const signInResolved = signInItem ? { label: signInItem.label, href: resolve(APP_ROUTES.signIn) } : undefined;
  const signUpResolved = signUpItem ? { label: signUpItem.label, href: resolve(APP_ROUTES.signUp) } : undefined;
  const signInLabel = signInResolved?.label ?? fallbackSignInLabel;
  const primaryAction = signUpResolved
    ? { label: signUpResolved.label, href: signUpResolved.href, uiKey: GET_STARTED_UI_KEY }
    : { label: signInLabel, href: resolve(APP_ROUTES.signIn), uiKey: SIGN_IN_UI_KEY };
  const signInAction = signInResolved && signUpResolved ? signInResolved : undefined;
  return { signInResolved, signUpResolved, signInAction, primaryAction };
}

/** Resolves the `<link rel="shortcut icon">` MIME type matching Starlight's favicon handling. */
export function resolveFaviconType(href: string): string {
  const path = href.split("?", 1)[0]?.toLowerCase() ?? "";
  if (path.endsWith(".svg")) return "image/svg+xml";
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
  if (path.endsWith(".webp")) return "image/webp";
  return "image/x-icon";
}

/** Builds the complete, literal-free view model for `SiteHeader.astro`. */
export function resolveHeaderItems(input: HeaderModelInput): HeaderModel {
  const resolve = (href: string) => resolveMarketingHref(href, input.workspaceUrl, input.serviceStatusUrl);
  const brandLabel = findHeaderLink(input.headerItems, APP_ROUTES.home)?.label ?? input.appName;
  const normalizedCurrent = input.currentPath.replace(/\/+$/u, "") || "/";

  const navItems = input.headerItems.filter(isNavItem).map((item, idx) =>
    mapNavEntry(item, idx, {
      normalizedCurrent,
      workspaceUrl: input.workspaceUrl,
      serviceStatusUrl: input.serviceStatusUrl,
    }),
  );
  const { signInResolved, signUpResolved, signInAction, primaryAction } = resolveHeaderActions(
    input.headerItems,
    resolve,
    input.signInLabel,
  );

  return {
    brandLabel,
    homeAriaLabel: homeAriaLabel(brandLabel),
    hasStoryStepsAttr: booleanAttr(input.showStorySteps),
    navItems,
    mobileLinks: collectMobileLinks(navItems, [signInResolved, signUpResolved]),
    signInAction,
    primaryAction,
    dropdownPreviews: SAMPLE_SLIDES.slice(0, 2),
    dropdownPreviewClass: "site-dropdown-preview",
    menuPreviewClass: "site-menu-preview-link",
  };
}
