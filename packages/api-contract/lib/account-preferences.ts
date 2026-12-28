import { themeModeSchema } from "@acme/config";
import { oc } from "@orpc/contract";
import { z } from "zod";
import { contractErrors } from "./errors.ts";

export const privateRpcPrefix = "/private/rpc";
const preferencesPath = `${privateRpcPrefix}/account/preferences` as const;
const accountPreferencesSchema = z.strictObject({ theme: themeModeSchema });

export const privateAccountContract = {
  account: {
    preferences: {
      get: oc
        .route({ method: "POST", path: `${preferencesPath}/get`, summary: "Read saved preferences" })
        .errors(contractErrors)
        .input(z.strictObject({}).optional())
        .output(accountPreferencesSchema),
      update: oc
        .route({ method: "POST", path: `${preferencesPath}/update`, summary: "Update saved preferences" })
        .errors(contractErrors)
        .input(accountPreferencesSchema.partial())
        .output(accountPreferencesSchema),
    },
  },
};
