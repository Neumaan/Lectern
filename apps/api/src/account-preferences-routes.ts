import {
  FIELD_ISSUE_MESSAGE,
  privateAccessErrors,
  privateAccountContract,
  privateRpcPrefix,
  type FieldIssueCode,
} from "@acme/api-contract";
import type { AccountProfile, Principal, WorkspaceAuth } from "@acme/auth";
import {
  deckLanguagesFor,
  defaultThemeModeFor,
  displayNameMaxLengthFor,
  isOfferedDeckLanguage,
  localeTagSchema,
  personalInstructionsMaxLengthFor,
  projectPublicLocalization,
  resolveDeckLanguage,
  type ProductSettings,
} from "@acme/config";
import {
  getAccountPreferences,
  getDisplayName,
  saveAccountPreferences,
  saveDisplayName,
  type AccountPreferences,
  type Database,
} from "@acme/db";
import { ReverificationRequiredFailure, UpstreamFailure, ValidationFailure } from "@acme/errors";
import { implement } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fastify";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest, RawServerDefault } from "fastify";
import type { BillingRouter } from "./billing-routes.ts";
import type { ApiRequestContext } from "./error-handler.ts";
import type { PublicSettingsStore } from "./public-settings-store.ts";
import { sanitizeRpcError } from "./rpc-routes.ts";
import { readVerifiedProfile } from "./verified-profile.ts";
import { createUnfinishedBriefRouter } from "./unfinished-brief-routes.ts";

type PreferencesContext = ApiRequestContext & {
  principal: Principal;
  acceptLanguage: string | undefined;
  authorization: string | undefined;
};

type BrowserHints = {
  browserLanguage?: string | undefined;
  browserLocale?: string | undefined;
  browserTimeZone?: string | undefined;
};

export type AccountPreferencesRoutesOptions = {
  database: Database;
  billing: BillingRouter;
  syncBillingAddress?:
    | ((tenantId: Principal["tenantId"], address: string) => Promise<{ synced: boolean }>)
    | undefined;
  settingsStore: PublicSettingsStore;
  auth?: WorkspaceAuth | undefined;
  /** How recent the sign-in must be to change the sign-in email. Without it, the email cannot be changed. */
  emailChangeSignInWindowSeconds: number | undefined;
};

type ProfileHandlerDeps = {
  database: Database;
  syncBillingAddress: AccountPreferencesRoutesOptions["syncBillingAddress"];
  settingsStore: PublicSettingsStore;
  auth: WorkspaceAuth | undefined;
  windowSeconds: number | undefined;
};

type AccountBuilder = ReturnType<typeof implement<typeof privateAccountContract>>;

function preferencesPolicy(settings: ProductSettings) {
  return {
    defaultTheme: defaultThemeModeFor(settings),
    deckLanguages: deckLanguagesFor(settings),
    localization: projectPublicLocalization(settings),
    personalInstructionsMaxLength: personalInstructionsMaxLengthFor(settings),
  };
}

type PreferencesPolicy = ReturnType<typeof preferencesPolicy>;

function firstAcceptLanguage(header: string | string[] | undefined): string | undefined {
  if (typeof header !== "string") return undefined;
  const parsed = localeTagSchema.safeParse(header.split(",", 1)[0]?.split(";", 1)[0]?.trim());
  return parsed.success ? parsed.data : undefined;
}

function resolveDefaults(
  { defaultTheme, deckLanguages, localization }: PreferencesPolicy,
  hints: BrowserHints = {},
  acceptLanguage?: string,
): AccountPreferences {
  const browserLanguage = hints.browserLanguage ?? hints.browserLocale ?? acceptLanguage;
  return {
    theme: defaultTheme,
    deckLanguage: resolveDeckLanguage(browserLanguage, deckLanguages),
    regionalLocale: hints.browserLocale ?? hints.browserLanguage ?? acceptLanguage ?? localization.locale,
    timeZone: hints.browserTimeZone ?? localization.timeZone,
    personalInstructions: "",
  };
}

/** Refuses one field with a code. The page shows its published copy for that code. */
function fieldError(field: string, code: FieldIssueCode, limit?: number): never {
  const issue = { path: field, message: FIELD_ISSUE_MESSAGE, code, ...(limit === undefined ? {} : { limit }) };
  throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: [field], issues: [issue] });
}

function validateDisplayName(displayName: string, maxLength: number): void {
  if (displayName.length === 0) fieldError("displayName", "required");
  if (displayName.length > maxLength) fieldError("displayName", "too_long", maxLength);
}

function validatePreferencesInput(
  { deckLanguages, personalInstructionsMaxLength }: PreferencesPolicy,
  input: { deckLanguage?: string | undefined; personalInstructions?: string | undefined },
): void {
  if (input.deckLanguage !== undefined && !isOfferedDeckLanguage(input.deckLanguage, deckLanguages)) {
    fieldError("deckLanguage", "not_offered");
  }
  if (
    input.personalInstructions !== undefined &&
    input.personalInstructions.length > personalInstructionsMaxLength
  ) {
    fieldError("personalInstructions", "too_long", personalInstructionsMaxLength);
  }
}

const projectPreferencesResponse = (
  stored: AccountPreferences,
  { deckLanguages, personalInstructionsMaxLength }: PreferencesPolicy,
) => ({ ...stored, deckLanguages, personalInstructionsMaxLength });

const projectProfileResponse = (displayName: string, displayNameMaxLength: number, profile: AccountProfile) => ({
  displayName,
  displayNameMaxLength,
  email: profile.email,
  avatarUrl: profile.avatarUrl,
  linkedMethods: [...profile.linkedMethods],
});

function requireAuth(auth: WorkspaceAuth | undefined): WorkspaceAuth {
  if (auth === undefined) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
  return auth;
}

function requireRecentFirstFactor(principal: Principal, windowSeconds: number | undefined): void {
  if (windowSeconds === undefined) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: false });
  const age = principal.firstFactorAgeSeconds;
  if (age === undefined || !Number.isFinite(age) || age < 0 || age > windowSeconds) {
    throw new ReverificationRequiredFailure({ code: "REVERIFICATION_REQUIRED" });
  }
}

function createPreferencesHandlers(os: AccountBuilder, { database, settingsStore }: ProfileHandlerDeps) {
  const builder = os.$context<PreferencesContext>();
  return {
    get: builder.account.preferences.get.handler(async ({ input, context: { principal, acceptLanguage } }) => {
      const { settings } = await settingsStore.read();
      const policy = preferencesPolicy(settings);
      const defaults = resolveDefaults(policy, input, acceptLanguage);
      const stored = await database.withTenant(principal.tenantId, (tx) =>
        getAccountPreferences(tx, principal.userId, defaults),
      );
      return projectPreferencesResponse(stored, policy);
    }),
    update: builder.account.preferences.update.handler(
      async ({ input, context: { principal, acceptLanguage } }) => {
        const { settings } = await settingsStore.read();
        const policy = preferencesPolicy(settings);
        validatePreferencesInput(policy, input);
        const defaults = resolveDefaults(policy, input, acceptLanguage);
        const stored = await database.withTenant(principal.tenantId, (tx) =>
          saveAccountPreferences(tx, principal.userId, input, defaults),
        );
        return projectPreferencesResponse(stored, policy);
      },
    ),
  };
}

function createEmailChangeHandler(os: AccountBuilder, { auth, windowSeconds }: ProfileHandlerDeps) {
  return os
    .$context<PreferencesContext>()
    .account.profile.email.change.handler(async ({ input, context: { principal, authorization } }) => {
      requireRecentFirstFactor(principal, windowSeconds);
      const result = await requireAuth(auth).startEmailChange(authorization, input.email);
      if (result.kind === "rejected") fieldError("email", "rejected");
      if (result.kind !== "verification-sent") {
        throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
      }
      return { status: "verification-sent" as const, email: result.email };
    });
}

function createEmailVerifyHandler(os: AccountBuilder, deps: ProfileHandlerDeps) {
  return os
    .$context<PreferencesContext>()
    .account.profile.email.verify.handler(async ({ input, context: { principal, authorization } }) => {
      requireRecentFirstFactor(principal, deps.windowSeconds);
      const result = await requireAuth(deps.auth).completeEmailChange(authorization, input.email, input.code);
      if (result.kind === "incorrect") fieldError("code", "incorrect");
      if (result.kind === "expired") fieldError("code", "expired");
      if (result.kind !== "updated") throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
      if (result.profile.email !== null && deps.syncBillingAddress !== undefined) {
        await deps.syncBillingAddress(principal.tenantId, result.profile.email);
      }
      const [{ settings }, displayName] = await Promise.all([
        deps.settingsStore.read(),
        deps.database.withTenant(principal.tenantId, (tx) => getDisplayName(tx, principal.userId)),
      ]);
      return projectProfileResponse(displayName, displayNameMaxLengthFor(settings), result.profile);
    });
}

function createProfileHandlers(os: AccountBuilder, deps: ProfileHandlerDeps) {
  const builder = os.$context<PreferencesContext>();
  return {
    get: builder.account.profile.get.handler(async ({ context: { principal, authorization } }) => {
      const { settings } = await deps.settingsStore.read();
      const [profile, displayName] = await Promise.all([
        readVerifiedProfile(deps.auth, authorization),
        deps.database.withTenant(principal.tenantId, (tx) => getDisplayName(tx, principal.userId)),
      ]);
      return projectProfileResponse(displayName, displayNameMaxLengthFor(settings), profile);
    }),
    update: builder.account.profile.update.handler(async ({ input, context: { principal, authorization } }) => {
      const { settings } = await deps.settingsStore.read();
      const maxLength = displayNameMaxLengthFor(settings);
      validateDisplayName(input.displayName, maxLength);
      const profile = await readVerifiedProfile(deps.auth, authorization);
      const displayName = await deps.database.withTenant(principal.tenantId, (tx) =>
        saveDisplayName(tx, principal.userId, input.displayName),
      );
      return projectProfileResponse(displayName, maxLength, profile);
    }),
    email: {
      change: createEmailChangeHandler(os, deps),
      verify: createEmailVerifyHandler(os, deps),
    },
  };
}

export function registerAccountPreferencesRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, FastifyRequest["raw"], FastifyReply["raw"], TLogger>,
  options: AccountPreferencesRoutesOptions,
) {
  const os = implement(privateAccountContract);
  const deps: ProfileHandlerDeps = {
    database: options.database,
    syncBillingAddress: options.syncBillingAddress,
    settingsStore: options.settingsStore,
    auth: options.auth,
    windowSeconds: options.emailChangeSignInWindowSeconds,
  };
  const router = os.$context<PreferencesContext>().router({
    billing: options.billing,
    account: {
      preferences: createPreferencesHandlers(os, deps),
      profile: createProfileHandlers(os, deps),
      brief: createUnfinishedBriefRouter(options),
    },
  });
  const handler = new RPCHandler<PreferencesContext>(router, { interceptors: [sanitizeRpcError] });
  api.post(`${privateRpcPrefix}/*`, async (request, reply) => {
    const { principal } = request;
    if (principal === null) return reply.code(401).send(privateAccessErrors.unauthorized);
    const context: PreferencesContext = {
      principal,
      requestId: request.id,
      log: request.log,
      acceptLanguage: firstAcceptLanguage(request.headers["accept-language"]),
      authorization: request.headers.authorization,
    };
    const { matched } = await handler.handle(request, reply, { prefix: privateRpcPrefix, context });
    if (!matched) return reply.code(404).send(privateAccessErrors.unavailable);
    return reply;
  });
}
