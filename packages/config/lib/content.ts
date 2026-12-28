import { z } from "zod";
import contentDefaults from "../defaults/content.json" with { type: "json" };

export const publicContentPath = "/public/content";

const safeTextSchema = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^<>]+$/u);

const copyTokenPattern = /\{([A-Za-z]+)\}/gu;

/** Copy with `{token}` placeholders. Every required token must appear, and no other token may. */
const templateTextSchema = (max: number, required: readonly string[], optional: readonly string[] = []) =>
  safeTextSchema(max).refine(
    (text) => {
      const tokens = new Set([...text.matchAll(copyTokenPattern)].map((match) => match[1]));
      const allowed = new Set([...required, ...optional]);
      return (
        required.every((token) => tokens.has(token)) && [...tokens].every((token) => allowed.has(token ?? ""))
      );
    },
    `Use the placeholders ${[...required, ...optional].map((token) => `{${token}}`).join(", ")} only.`,
  );

export const publicNavigationSchema = z
  .object({
    siteNavLabel: safeTextSchema(80),
    homeLabel: safeTextSchema(60),
    helpLabel: safeTextSchema(60),
    getHelpLabel: safeTextSchema(60),
    openWorkspaceLabel: safeTextSchema(60),
    publicSiteLabel: safeTextSchema(60),
    skipToContentLabel: safeTextSchema(60),
  })
  .strict();

export const publicCopySchema = z
  .object({
    homeTitle: safeTextSchema(80),
    homeDescription: safeTextSchema(240),
    homeLead: safeTextSchema(300),
    helpTitle: safeTextSchema(80),
    helpDescription: safeTextSchema(240),
    helpOpenHeading: safeTextSchema(120),
    helpOpenBody: safeTextSchema(400),
    helpRecoveryHeading: safeTextSchema(120),
    helpRecoveryBody: safeTextSchema(400),
    workspaceHeading: safeTextSchema(80),
    availableArtifactsHeading: safeTextSchema(120),
    emptyArtifactsMessage: safeTextSchema(240),
    workspaceHelpNote: safeTextSchema(240),
    unavailableHeading: safeTextSchema(120),
    unavailableBody: safeTextSchema(240),
    reloadLabel: safeTextSchema(60),
    sessionExpiredHeading: safeTextSchema(120),
    sessionExpiredBody: safeTextSchema(240),
    signInAgainLabel: safeTextSchema(60),
    rateLimitedHeading: safeTextSchema(120),
    rateLimitedBody: safeTextSchema(240),
    notFoundHeading: safeTextSchema(120),
    notFoundBody: safeTextSchema(240),
    notFoundSiteMessage: safeTextSchema(240),
    backToWorkspaceLabel: safeTextSchema(60),
    retryLabel: safeTextSchema(60),
    referenceLabel: safeTextSchema(60),
    settingsErrorMessage: safeTextSchema(240),
    settingsFallbackMessage: safeTextSchema(240),
    titleTemplate: templateTextSchema(120, ["heading"], ["appName"]),
    guestUnavailableHeading: safeTextSchema(120),
    artifactUnavailableMessage: safeTextSchema(240),
    sourceUnavailableMessage: safeTextSchema(240),
    preferencesHeading: safeTextSchema(80),
    preferencesIntro: safeTextSchema(240),
    themeLabel: safeTextSchema(80),
    themeDescription: safeTextSchema(240),
    themeSystemLabel: safeTextSchema(60),
    themeLightLabel: safeTextSchema(60),
    themeDarkLabel: safeTextSchema(60),
    savePreferencesLabel: safeTextSchema(60),
    savingPreferencesLabel: safeTextSchema(60),
    preferencesSavedMessage: safeTextSchema(80),
    preferencesLoadErrorMessage: safeTextSchema(240),
    preferencesSaveErrorMessage: safeTextSchema(240),
    deckLanguageLabel: safeTextSchema(80),
    deckLanguageDescription: safeTextSchema(240),
    regionalLocaleLabel: safeTextSchema(80),
    regionalLocaleDescription: safeTextSchema(240),
    timeZoneLabel: safeTextSchema(80),
    timeZoneDescription: safeTextSchema(240),
    formattingPreviewLabel: safeTextSchema(80),
    formattingPreviewDateLabel: safeTextSchema(80),
    formattingPreviewNumberLabel: safeTextSchema(80),
    regionalFormatErrorMessage: safeTextSchema(240),
    staffConsoleHeading: safeTextSchema(80),
    staffConsoleDescription: safeTextSchema(240),
    staffConsoleActiveVersionLabel: safeTextSchema(80),
    staffConsoleNoActiveVersion: safeTextSchema(120),
    staffConsoleVersionsHeading: safeTextSchema(120),
    staffConsoleEmptyVersions: safeTextSchema(240),
    staffConsoleAuditHeading: safeTextSchema(120),
    staffConsoleEmptyAudit: safeTextSchema(240),
    staffConsoleLoadingMessage: safeTextSchema(120),
    staffConsoleVersionColumn: safeTextSchema(60),
    staffConsoleSourceColumn: safeTextSchema(60),
    staffConsoleActorColumn: safeTextSchema(60),
    staffConsoleReasonColumn: safeTextSchema(60),
    staffConsolePublishedAtColumn: safeTextSchema(60),
    staffConsoleActionColumn: safeTextSchema(60),
    staffConsoleCreatedAtColumn: safeTextSchema(60),
    staffConsoleActiveBadge: safeTextSchema(40),
    staffConsolePublishAction: safeTextSchema(40),
    staffConsoleRollbackAction: safeTextSchema(40),
    staffConsoleReverificationHeading: safeTextSchema(120),
    staffConsoleReverificationBody: safeTextSchema(240),
    staffConsoleErrorMessage: safeTextSchema(240),
    personalInstructionsLabel: safeTextSchema(80),
    personalInstructionsDescription: safeTextSchema(240),
    personalInstructionsCounter: templateTextSchema(40, ["count", "max"]),
    personalInstructionsTooLongMessage: templateTextSchema(240, ["max"]),
    staffConsoleActionsHeading: safeTextSchema(80),
    staffConsoleDraftLabel: safeTextSchema(80),
    staffConsoleDraftHint: safeTextSchema(240),
    staffConsoleInvalidDraftMessage: safeTextSchema(240),
    staffConsolePublishHeading: safeTextSchema(80),
    staffConsolePublishSubmitAction: safeTextSchema(60),
    staffConsoleRollbackSubmitAction: safeTextSchema(60),
    staffConsoleReasonLabel: safeTextSchema(60),
    staffConsoleReviewAction: safeTextSchema(60),
    staffConsoleReviewingLabel: safeTextSchema(60),
    staffConsoleReviewHeading: safeTextSchema(80),
    staffConsoleNoChangesMessage: safeTextSchema(240),
    staffConsoleChangedFieldsLabel: safeTextSchema(80),
    staffConsolePublishingLabel: safeTextSchema(60),
    staffConsolePublishedMessage: templateTextSchema(160, ["version"]),
    staffConsolePendingDeliveryMessage: templateTextSchema(200, ["version"]),
    staffConsoleRollbackHeading: safeTextSchema(120),
    staffConsoleRollbackVersionLabel: safeTextSchema(80),
    staffConsoleRollbackReasonRequired: safeTextSchema(160),
    staffConsoleRollingBackLabel: safeTextSchema(60),
    staffConsoleRolledBackMessage: templateTextSchema(200, ["sourceVersion", "version"]),
    staffConsoleRepairDeliveryAction: safeTextSchema(60),
    staffConsoleRepairingLabel: safeTextSchema(60),
    staffConsoleRepairedMessage: templateTextSchema(200, ["version"]),
    staffConsoleRepairPendingMessage: templateTextSchema(200, ["version"]),
    staffConsoleCheckReadinessAction: safeTextSchema(60),
    staffConsoleCheckingReadinessLabel: safeTextSchema(60),
    staffConsoleReadinessReadyMessage: safeTextSchema(160),
    staffConsoleReadinessUnavailableMessage: safeTextSchema(160),
    staffConsoleConflictHeading: safeTextSchema(120),
    staffConsoleConflictBody: safeTextSchema(240),
    staffConsoleReloadHistoryAction: safeTextSchema(60),
    staffConsoleActionNotFoundMessage: safeTextSchema(200),
    staffConsoleActionErrorMessage: safeTextSchema(240),
    staffConsoleReverificationActionBody: safeTextSchema(240),
    staffConsoleIdempotencyKeyLabel: safeTextSchema(80),
    staffConsoleCancelAction: safeTextSchema(40),
    staffConsoleReplayedMessage: safeTextSchema(160),
    profileHeading: safeTextSchema(80),
    profileIntro: safeTextSchema(240),
    profileDetailsHeading: safeTextSchema(80),
    profileAvatarAlt: safeTextSchema(80),
    displayNameLabel: safeTextSchema(80),
    displayNameDescription: templateTextSchema(240, ["max"]),
    displayNameCounter: templateTextSchema(40, ["count", "max"]),
    displayNameRequiredMessage: safeTextSchema(240),
    displayNameTooLongMessage: templateTextSchema(240, ["max"]),
    saveProfileLabel: safeTextSchema(60),
    savingProfileLabel: safeTextSchema(60),
    profileSavedMessage: safeTextSchema(80),
    profileLoadErrorMessage: safeTextSchema(240),
    profileSaveErrorMessage: safeTextSchema(240),
    verifiedEmailLabel: safeTextSchema(80),
    verifiedEmailUnavailableMessage: safeTextSchema(240),
    linkedMethodsLabel: safeTextSchema(80),
    linkedMethodEmailLabel: safeTextSchema(60),
    linkedMethodGoogleLabel: safeTextSchema(60),
    linkedMethodsUnavailableMessage: safeTextSchema(240),
    securityHeading: safeTextSchema(80),
    securityIntro: safeTextSchema(240),
    signOutEverywhereLabel: safeTextSchema(60),
    signingOutEverywhereLabel: safeTextSchema(60),
    signOutEverywhereSuccessMessage: safeTextSchema(240),
    signOutEverywhereErrorMessage: safeTextSchema(240),
    changeEmailHeading: safeTextSchema(80),
    changeEmailDescription: safeTextSchema(240),
    newEmailLabel: safeTextSchema(80),
    sendEmailChangeCodeLabel: safeTextSchema(60),
    sendingEmailChangeCodeLabel: safeTextSchema(60),
    emailChangeCodeLabel: safeTextSchema(80),
    emailChangeCodePrompt: templateTextSchema(240, ["email"]),
    verifyEmailChangeLabel: safeTextSchema(60),
    verifyingEmailChangeLabel: safeTextSchema(60),
    cancelEmailChangeLabel: safeTextSchema(40),
    emailChangeSuccessMessage: safeTextSchema(120),
    emailChangeReauthHeading: safeTextSchema(120),
    emailChangeReauthBody: safeTextSchema(240),
    emailChangeInvalidEmailMessage: safeTextSchema(160),
    emailChangeInvalidCodeMessage: safeTextSchema(160),
    emailChangeErrorMessage: safeTextSchema(240),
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
    close: label,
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
    sliderThumb: templateTextSchema(80, ["index"]),
    labelledSliderThumb: templateTextSchema(80, ["label", "index"]),
    otpDigit: templateTextSchema(80, ["index"]),
    labelledOtpDigit: templateTextSchema(80, ["label", "index"]),
  })
  .strict();

export const publicContentSchema = z
  .object({
    navigation: publicNavigationSchema,
    copy: publicCopySchema,
    signIn: signInCopySchema,
    uiLabels: uiLabelsSchema,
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
  [S in keyof PublicContent]?: { [K in keyof PublicContent[S]]?: PublicContent[S][K] | undefined } | undefined;
};

export const defaultPublicContent: PublicContent = publicContentSchema.parse(contentDefaults, { jitless: true });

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
