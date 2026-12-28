import {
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

export const privateRpcPrefix = "/private/rpc";
const preferencesPath = `${privateRpcPrefix}/account/preferences` as const;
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
