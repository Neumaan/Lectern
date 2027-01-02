import { z } from "zod";
import { safeTextSchema, templateTextSchema } from "./content-copy.ts";

const label = safeTextSchema(80);

/** Accessible names and visible labels of the shared UI kit. */
export const uiLabelsSchema = z
  .object({
    siteSignIn: label,
    siteGetStarted: label,
    siteSignInHelp: safeTextSchema(400),
    staffConsoleMarketingPreviewHeading: label,
    staffConsoleNoArtworkMessage: safeTextSchema(120),
    staffConsoleMotionPresetLabel: label,
    staffConsoleMotionStoryLabel: label,
    staffConsoleMotionStillLabel: label,
    staffConsoleDefaultIntervalLabel: label,
    staffConsoleIntervalAnnualLabel: label,
    staffConsoleIntervalMonthlyLabel: label,
    close: label,
    back: label,
    loading: label,
    selectDate: label,
    previous: label,
    next: label,
    previousPage: label,
    nextPage: label,
    morePages: label,
    pagination: label,
    breadcrumb: label,
    more: label,
    toggleSidebar: label,
    copy: label,
    copyCode: label,
    copied: label,
    filterRows: label,
    selectAllRows: label,
    messages: label,
    jumpToLatest: label,
    details: label,
    trace: label,
    resizePanels: label,
    resizeDrawer: label,
    searchCommands: label,
    noCommands: label,
    noMatches: label,
    carousel: label,
    slide: label,
    calendarNavigation: label,
    previousMonth: label,
    nextMonth: label,
    sidebar: label,
    removeItem: templateTextSchema(80, ["name"]),
    messageFrom: templateTextSchema(80, ["sender"]),
    selectRow: templateTextSchema(80, ["row"]),
    pageOfTotal: templateTextSchema(80, ["page", "totalPages"]),
    slidePosition: templateTextSchema(80, ["position", "total"]),
    sliderThumb: templateTextSchema(80, ["index"]),
    labelledSliderThumb: templateTextSchema(80, ["label", "index"]),
    otpDigit: templateTextSchema(80, ["index"]),
    labelledOtpDigit: templateTextSchema(80, ["label", "index"]),
  })
  .strict();

export type UiLabels = z.infer<typeof uiLabelsSchema>;

/** The original JSON representation has a fixed key set. Add future labels only to uiLabelsSchema. */
const originalLabelNames: ReadonlySet<string> = new Set([
  "close",
  "back",
  "loading",
  "selectDate",
  "previous",
  "next",
  "previousPage",
  "nextPage",
  "morePages",
  "pagination",
  "breadcrumb",
  "more",
  "toggleSidebar",
  "copy",
  "copyCode",
  "copied",
  "filterRows",
  "selectAllRows",
  "messages",
  "jumpToLatest",
  "details",
  "trace",
  "resizePanels",
  "resizeDrawer",
  "searchCommands",
  "noCommands",
  "noMatches",
  "carousel",
  "slide",
  "calendarNavigation",
  "previousMonth",
  "nextMonth",
  "sidebar",
  "removeItem",
  "messageFrom",
  "selectRow",
  "pageOfTotal",
  "slidePosition",
  "sliderThumb",
  "labelledSliderThumb",
  "otpDigit",
  "labelledOtpDigit",
] satisfies (keyof UiLabels)[]);

export function isOriginalUiLabel(key: string) {
  return originalLabelNames.has(key);
}

export function originalUiLabels<T>(labels: Record<string, T>) {
  return Object.fromEntries(Object.entries(labels).filter(([key]) => isOriginalUiLabel(key)));
}
