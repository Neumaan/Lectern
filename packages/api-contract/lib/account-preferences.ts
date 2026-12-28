import {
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
const accountPreferencesSchema = z.strictObject({
  theme: themeModeSchema,
  deckLanguage: localeTagSchema,
  regionalLocale: localeTagSchema,
  timeZone: timeZoneSchema,
  personalInstructions: z.string(),
});
const accountPreferencesOutputSchema = accountPreferencesSchema.extend({
  personalInstructionsMaxLength: personalInstructionsMaxLengthSchema,
});
const accountPreferencesGetInputSchema = z
  .strictObject({
    browserLanguage: localeTagSchema.optional(),
    browserLocale: localeTagSchema.optional(),
    browserTimeZone: timeZoneSchema.optional(),
  })
  .optional();

const accountProfileLinkedMethodSchema = z.enum(["email", "google"]);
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

export const privateAccountContract = {
  account: {
    preferences: {
      get: oc
        .route({ method: "POST", path: `${preferencesPath}/get`, summary: "Read saved preferences" })
        .errors(contractErrors)
        .input(accountPreferencesGetInputSchema)
        .output(accountPreferencesOutputSchema),
      update: oc
        .route({ method: "POST", path: `${preferencesPath}/update`, summary: "Update saved preferences" })
        .errors(contractErrors)
        .input(accountPreferencesSchema.partial())
        .output(accountPreferencesOutputSchema),
    },
    profile: {
      get: oc
        .route({ method: "POST", path: `${profilePath}/get`, summary: "Read account profile" })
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
  transport,
}: {
  origin: string;
  transport?: RPCLinkOptions<Record<never, never>>["fetch"];
}): PrivateAccountClient {
  return createORPCClient(
    new RPCLink({
      url: `${origin.replace(/\/$/u, "")}${privateRpcPrefix}`,
      ...(transport === undefined ? {} : { fetch: transport }),
    }),
  );
}
