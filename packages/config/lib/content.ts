import { z } from "zod";
import billingCopyDefaults from "../defaults/billing-copy.json" with { type: "json" };
import contentDefaults from "../defaults/content.json" with { type: "json" };
import signInDefaults from "../defaults/sign-in.json" with { type: "json" };
import { copyTokenPattern, publicCopySchema, safeTextSchema, templateTextSchema } from "./content-copy.ts";
import { marketingSettingsSchema } from "./marketing.ts";

export { publicCopySchema } from "./content-copy.ts";

export const publicContentPath = "/public/content";

export const publicNavigationSchema = z
  .object({
    siteNavLabel: safeTextSchema(80),
    homeLabel: safeTextSchema(60),
    helpLabel: safeTextSchema(60),
    getHelpLabel: safeTextSchema(60),
    openWorkspaceLabel: safeTextSchema(60),
    publicSiteLabel: safeTextSchema(60),
    skipToContentLabel: safeTextSchema(60),
    accountNavLabel: safeTextSchema(60),
    preferencesLabel: safeTextSchema(60),
    profileLabel: safeTextSchema(60),
    securityLabel: safeTextSchema(60),
    billingLabel: safeTextSchema(60),
    signOutLabel: safeTextSchema(60),
  })
  .strict();

const label = safeTextSchema(80);
const message = safeTextSchema(240);

export const signInCopySchema = z
  .object({
    heading: label,
    introEmailAndGoogle: message,
    introEmailOnly: message,
    introGoogleOnly: message,
    completingGoogle: message,
    loadingMethods: message,
    noscriptMessage: message,
    emailLabel: label,
    sendCodeLabel: label,
    sendingCodeLabel: label,
    resendCodeLabel: label,
    resendingCodeLabel: label,
    changeEmailLabel: label,
    codePrompt: templateTextSchema(240, ["email"], ["codeLength"]),
    codeResentTitle: label,
    codeResentBody: message,
    codeLabel: label,
    verifyLabel: label,
    verifyingLabel: label,
    googleLabel: label,
    googleOpeningLabel: label,
    authenticatorPrompt: templateTextSchema(240, [], ["codeLength"]),
    authenticatorCodeLabel: label,
    backupCodePrompt: message,
    backupCodeLabel: label,
    useBackupCodeLabel: label,
    useAuthenticatorLabel: label,
    notApprovedTitle: label,
    notApprovedBody: message,
    incorrectTitle: label,
    incorrectBody: message,
    authenticatorIncorrectBody: message,
    backupCodeIncorrectTitle: label,
    backupCodeIncorrectBody: message,
    expiredTitle: label,
    expiredBody: message,
    unavailableTitle: label,
    unavailableBody: message,
    rateLimitedTitle: label,
    rateLimitedBody: message,
    googleNotApprovedTitle: label,
    googleNotApprovedBody: message,
    cancelledTitle: label,
    cancelledBody: message,
    signUpHeading: label,
    signUpIntro: message,
    termsNotice: message,
    signUpLinkLabel: label,
    signInLinkLabel: label,
    refusedTitle: label,
    refusedBody: message,
    acceptInvitationLabel: label,
    invitationRefusedTitle: label,
    invitationRefusedBody: message,
    recoveryNotice: message,
  })
  .strict();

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

export const publicContentSchema = z
  .object({
    navigation: publicNavigationSchema,
    copy: publicCopySchema,
    signIn: signInCopySchema,
    uiLabels: uiLabelsSchema,
    marketing: marketingSettingsSchema.optional(),
  })
  .strict();

export const navigationOverridesSchema = publicNavigationSchema.partial();
export const copyOverridesSchema = publicCopySchema.partial();
export const signInOverridesSchema = signInCopySchema.partial();
export const uiLabelsOverridesSchema = uiLabelsSchema.partial();

export type PublicNavigation = z.infer<typeof publicNavigationSchema>;
export type PublicCopy = z.infer<typeof publicCopySchema>;
export type SignInCopy = z.infer<typeof signInCopySchema>;
export type UiLabels = z.infer<typeof uiLabelsSchema>;
export type PublicContent = z.infer<typeof publicContentSchema>;
export type ContentOverrides = {
  [S in Exclude<keyof PublicContent, "marketing">]?:
    | { [K in keyof PublicContent[S]]?: PublicContent[S][K] | undefined }
    | undefined;
};

export const defaultPublicContent: PublicContent = publicContentSchema.parse(
  {
    ...contentDefaults,
    copy: { ...contentDefaults.copy, ...billingCopyDefaults },
    signIn: signInDefaults,
  },
  { jitless: true },
);

export function mergePublicContent(overrides?: ContentOverrides): PublicContent {
  if (!overrides) return defaultPublicContent;
  return publicContentSchema.parse({
    navigation: { ...defaultPublicContent.navigation, ...overrides.navigation },
    copy: { ...defaultPublicContent.copy, ...overrides.copy },
    signIn: { ...defaultPublicContent.signIn, ...overrides.signIn },
    uiLabels: { ...defaultPublicContent.uiLabels, ...overrides.uiLabels },
  });
}

/** Fills `{token}` placeholders. A placeholder without a value is an error, so it never reaches the page. */
export function formatCopy(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(copyTokenPattern, (_match, token: string) => {
    const value = values[token];
    if (value === undefined) throw new RangeError(`Missing copy value for {${token}}.`);
    return String(value);
  });
}

const signInProblemKeys = {
  "not-approved": ["notApprovedTitle", "notApprovedBody"],
  incorrect: ["incorrectTitle", "incorrectBody"],
  "authenticator-incorrect": ["incorrectTitle", "authenticatorIncorrectBody"],
  "backup-code-incorrect": ["backupCodeIncorrectTitle", "backupCodeIncorrectBody"],
  expired: ["expiredTitle", "expiredBody"],
  unavailable: ["unavailableTitle", "unavailableBody"],
  "rate-limited": ["rateLimitedTitle", "rateLimitedBody"],
  "google-not-approved": ["googleNotApprovedTitle", "googleNotApprovedBody"],
  cancelled: ["cancelledTitle", "cancelledBody"],
  /** One message for every refused sign-up, so it never says whether the address is known. */
  refused: ["refusedTitle", "refusedBody"],
  "invitation-refused": ["invitationRefusedTitle", "invitationRefusedBody"],
} as const satisfies Record<string, readonly [keyof SignInCopy, keyof SignInCopy]>;

export type SignInProblem = keyof typeof signInProblemKeys;

export function signInProblemCopy(copy: SignInCopy, problem: SignInProblem): { title: string; body: string } {
  const [title, body] = signInProblemKeys[problem];
  return { title: copy[title], body: copy[body] };
}

/** The intro sentence names only the sign-in methods the features enable. */
export function signInIntro(
  copy: SignInCopy,
  methods: { readonly emailCodeSignIn: boolean; readonly googleSignIn: boolean },
): string {
  if (methods.emailCodeSignIn && methods.googleSignIn) return copy.introEmailAndGoogle;
  return methods.emailCodeSignIn ? copy.introEmailOnly : copy.introGoogleOnly;
}
