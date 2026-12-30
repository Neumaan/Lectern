import {
  deckLanguageSettingsSchema,
  displayNameMaxLengthSchema,
  googleAvatarOrigin,
  localeTagSchema,
  personalInstructionsMaxLengthSchema,
  themeModeSchema,
  timeZoneSchema,
} from "@acme/config";
import { createORPCClient } from "@orpc/client";
import { RPCLink, type RPCLinkOptions } from "@orpc/client/fetch";
import { oc, type ContractRouterClient } from "@orpc/contract";
import { z } from "zod";
import { contractErrors } from "./errors.ts";
import { serviceContractErrors } from "./config-contract.ts";

export const privateRpcPrefix = "/private/rpc";
const preferencesPath = `${privateRpcPrefix}/account/preferences` as const;
const profilePath = `${privateRpcPrefix}/account/profile` as const;
const preferencesReadPath = `${preferencesPath}/get` as const;
const profileReadPath = `${profilePath}/get` as const;
const overviewPath = `${privateRpcPrefix}/billing/overview` as const;
const privateRpcReadPaths: ReadonlySet<string> = new Set([preferencesReadPath, profileReadPath, overviewPath]);

/** Whether a path is a private procedure, or the prefix itself. */
export function isPrivateRpcPath(path: string): boolean {
  return path === privateRpcPrefix || path.startsWith(`${privateRpcPrefix}/`);
}

/** Whether a procedure may change an account. Every procedure counts as a write unless it is a known read. */
export function isPrivateRpcWritePath(path: string): boolean {
  return path.startsWith(`${privateRpcPrefix}/`) && !privateRpcReadPaths.has(path);
}

const accountPreferencesSchema = z.strictObject({
  theme: themeModeSchema,
  deckLanguage: localeTagSchema,
  regionalLocale: localeTagSchema,
  timeZone: timeZoneSchema,
  personalInstructions: z.string(),
});
const accountPreferencesOutputSchema = accountPreferencesSchema.extend({
  deckLanguages: deckLanguageSettingsSchema,
  personalInstructionsMaxLength: personalInstructionsMaxLengthSchema,
});
const browserPreferenceHints = {
  browserLanguage: localeTagSchema.optional(),
  browserLocale: localeTagSchema.optional(),
  browserTimeZone: timeZoneSchema.optional(),
};
const accountPreferencesGetInputSchema = z.strictObject(browserPreferenceHints).optional();
const accountPreferencesUpdateInputSchema = accountPreferencesSchema.partial().extend(browserPreferenceHints);

export const accountProfileLinkedMethodSchema = z.enum(["email", "google"]);
export type AccountProfileLinkedMethod = z.infer<typeof accountProfileLinkedMethodSchema>;
const accountProfileAvatarUrlSchema = z
  .url()
  .refine((value) => {
    const parsed = URL.parse(value);
    return parsed !== null && parsed.protocol === "https:" && parsed.origin === googleAvatarOrigin;
  }, "Avatar URL must come from the Google avatar host.")
  .nullable();
const accountProfileOutputSchema = z.strictObject({
  displayName: z.string(),
  displayNameMaxLength: displayNameMaxLengthSchema,
  email: z.string().nullable(),
  avatarUrl: accountProfileAvatarUrlSchema,
  linkedMethods: z.array(accountProfileLinkedMethodSchema),
});
const accountProfileGetInputSchema = z.strictObject({}).optional();
const accountProfileUpdateInputSchema = z.strictObject({
  displayName: z.string().trim(),
});
const emailChangeInputSchema = z.strictObject({
  email: z.string().trim().pipe(z.email().max(320)),
});
const emailChangeOutputSchema = z.strictObject({
  status: z.literal("verification-sent"),
  email: z.string().min(1),
});
const emailVerifyInputSchema = z.strictObject({
  email: z.string().trim().pipe(z.email().max(320)),
  code: z.string().trim().min(1).max(16),
});

const planPrice = z.strictObject({
  intervalMonths: z.int().positive(),
  usdCents: z.int().positive(),
  taxIncluded: z.boolean(),
});
const visiblePlan = z.strictObject({
  key: z.string().min(1),
  label: z.string().min(1),
  monthlyCredits: z.int().positive(),
  prices: z.array(planPrice).min(1),
});

export const privateAccountContract = {
  billing: {
    overview: oc
      .route({ method: "POST", path: overviewPath, summary: "Read billing overview" })
      .errors(contractErrors)
      .input(z.strictObject({}).optional())
      .output(z.strictObject({ plans: z.array(visiblePlan) })),
  },
  account: {
    preferences: {
      get: oc
        .route({ method: "POST", path: preferencesReadPath, summary: "Read saved preferences" })
        .errors(contractErrors)
        .input(accountPreferencesGetInputSchema)
        .output(accountPreferencesOutputSchema),
      update: oc
        .route({ method: "POST", path: `${preferencesPath}/update`, summary: "Update saved preferences" })
        .errors(contractErrors)
        .input(accountPreferencesUpdateInputSchema)
        .output(accountPreferencesOutputSchema),
    },
    profile: {
      get: oc
        .route({ method: "POST", path: profileReadPath, summary: "Read account profile" })
        .errors(contractErrors)
        .input(accountProfileGetInputSchema)
        .output(accountProfileOutputSchema),
      update: oc
        .route({ method: "POST", path: `${profilePath}/update`, summary: "Update account display name" })
        .errors(contractErrors)
        .input(accountProfileUpdateInputSchema)
        .output(accountProfileOutputSchema),
      email: {
        change: oc
          .route({
            method: "POST",
            path: `${profilePath}/email/change`,
            summary: "Start sign-in email change",
          })
          .errors(serviceContractErrors)
          .input(emailChangeInputSchema)
          .output(emailChangeOutputSchema),
        verify: oc
          .route({
            method: "POST",
            path: `${profilePath}/email/verify`,
            summary: "Verify and complete sign-in email change",
          })
          .errors(serviceContractErrors)
          .input(emailVerifyInputSchema)
          .output(accountProfileOutputSchema),
      },
    },
  },
};

export type PrivateAccountClient = ContractRouterClient<typeof privateAccountContract>;

export function createPrivateAccountClient({
  origin,
  deadlineMs,
  transport,
}: {
  origin: string;
  /** How long each call may take before it is cancelled. */
  deadlineMs: number;
  transport?: RPCLinkOptions<Record<never, never>>["fetch"];
}): PrivateAccountClient {
  return createORPCClient(
    new RPCLink({
      url: `${origin.replace(/\/$/u, "")}${privateRpcPrefix}`,
      interceptors: [
        (call) => {
          const deadline = AbortSignal.timeout(deadlineMs);
          const signal = call.signal ? AbortSignal.any([call.signal, deadline]) : deadline;
          return call.next({ ...call, signal });
        },
      ],
      ...(transport === undefined ? {} : { fetch: transport }),
    }),
  );
}
