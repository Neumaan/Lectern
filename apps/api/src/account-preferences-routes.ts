import { privateAccessErrors, privateAccountContract, privateRpcPrefix } from "@acme/api-contract";
import type { Principal, WorkspaceAuth } from "@acme/auth";
import {
  deckLanguagesFor,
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
import { UpstreamFailure, ValidationFailure } from "@acme/errors";
import { implement } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fastify";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest, RawServerDefault } from "fastify";
import type { ApiRequestContext } from "./error-handler.ts";
import type { PublicSettingsStore } from "./public-settings-store.ts";
import { sanitizeRpcError } from "./rpc-routes.ts";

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

function firstAcceptLanguage(header: string | string[] | undefined): string | undefined {
  if (typeof header !== "string") return undefined;
  const candidate = header.split(",", 1)[0]?.split(";", 1)[0]?.trim();
  const parsed = localeTagSchema.safeParse(candidate);
  return parsed.success ? parsed.data : undefined;
}

function resolveDefaults(
  settings: ProductSettings,
  hints: BrowserHints = {},
  acceptLanguage?: string,
): AccountPreferences {
  const deckLanguages = deckLanguagesFor(settings);
  const localization = projectPublicLocalization(settings);
  const browserLanguage = hints.browserLanguage ?? hints.browserLocale ?? acceptLanguage;
  return {
    theme: "system",
    deckLanguage: resolveDeckLanguage(browserLanguage, deckLanguages),
    regionalLocale: hints.browserLocale ?? hints.browserLanguage ?? acceptLanguage ?? localization.locale,
    timeZone: hints.browserTimeZone ?? localization.timeZone,
    personalInstructions: "",
  };
}

function validateDisplayName(displayName: string, maxLength: number): void {
  if (displayName.length === 0) {
    throw new ValidationFailure({
      code: "VALIDATION_ERROR",
      fields: ["displayName"],
      issues: [{ path: "displayName", message: "Enter a display name." }],
    });
  }
  if (displayName.length > maxLength) {
    throw new ValidationFailure({
      code: "VALIDATION_ERROR",
      fields: ["displayName"],
      issues: [{ path: "displayName", message: `Display name must be ${maxLength} characters or fewer.` }],
    });
  }
}

async function readVerifiedProfile(auth: WorkspaceAuth | undefined, authorization: string | undefined) {
  const profile = await auth?.profile(authorization);
  if (profile === undefined) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
  return profile;
}

export function registerAccountPreferencesRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, FastifyRequest["raw"], FastifyReply["raw"], TLogger>,
  database: Database,
  settingsStore: PublicSettingsStore,
  auth?: WorkspaceAuth,
) {
  const os = implement(privateAccountContract).$context<PreferencesContext>();
  const router = os.router({
    account: {
      preferences: {
        get: os.account.preferences.get.handler(async ({ input, context: { principal, acceptLanguage } }) => {
          const { settings } = await settingsStore.read();
          const defaults = resolveDefaults(settings, input, acceptLanguage);
          const stored = await database.withTenant(principal.tenantId, (tx) =>
            getAccountPreferences(tx, principal.userId, defaults),
          );
          return {
            ...stored,
            personalInstructionsMaxLength: personalInstructionsMaxLengthFor(settings),
          };
        }),
        update: os.account.preferences.update.handler(
          async ({ input, context: { principal, acceptLanguage } }) => {
            const { settings } = await settingsStore.read();
            const deckLanguages = deckLanguagesFor(settings);
            if (input.deckLanguage !== undefined && !isOfferedDeckLanguage(input.deckLanguage, deckLanguages)) {
              throw new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["deckLanguage"] });
            }
            const maxLength = personalInstructionsMaxLengthFor(settings);
            if (input.personalInstructions !== undefined && input.personalInstructions.length > maxLength) {
              throw new ValidationFailure({
                code: "VALIDATION_ERROR",
                fields: ["personalInstructions"],
                issues: [
                  {
                    path: "personalInstructions",
                    message: `Personal instructions must be ${maxLength} characters or fewer.`,
                  },
                ],
              });
            }
            const defaults = resolveDefaults(settings, {}, acceptLanguage);
            const stored = await database.withTenant(principal.tenantId, (tx) =>
              saveAccountPreferences(tx, principal.userId, input, defaults),
            );
            return {
              ...stored,
              personalInstructionsMaxLength: maxLength,
            };
          },
        ),
      },
      profile: {
        get: os.account.profile.get.handler(async ({ context: { principal, authorization } }) => {
          const { settings } = await settingsStore.read();
          const [profile, displayName] = await Promise.all([
            readVerifiedProfile(auth, authorization),
            database.withTenant(principal.tenantId, (tx) => getDisplayName(tx, principal.userId)),
          ]);
          return {
            displayName,
            displayNameMaxLength: displayNameMaxLengthFor(settings),
            email: profile.email,
            avatarUrl: profile.avatarUrl,
            linkedMethods: [...profile.linkedMethods],
          };
        }),
        update: os.account.profile.update.handler(async ({ input, context: { principal, authorization } }) => {
          const { settings } = await settingsStore.read();
          const maxLength = displayNameMaxLengthFor(settings);
          validateDisplayName(input.displayName, maxLength);
          const profile = await readVerifiedProfile(auth, authorization);
          const displayName = await database.withTenant(principal.tenantId, (tx) =>
            saveDisplayName(tx, principal.userId, input.displayName),
          );
          return {
            displayName,
            displayNameMaxLength: maxLength,
            email: profile.email,
            avatarUrl: profile.avatarUrl,
            linkedMethods: [...profile.linkedMethods],
          };
        }),
      },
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
