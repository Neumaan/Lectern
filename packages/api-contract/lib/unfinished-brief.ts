import { onboardingPolicySchema } from "@acme/config";
import { oc } from "@orpc/contract";
import { z } from "zod";
import { contractErrors } from "./errors.ts";
import { privateRpcPrefix } from "./private-rpc-paths.ts";

const path = `${privateRpcPrefix}/account/brief`;
export const unfinishedBriefReadPath = `${path}/get`;
export const unfinishedBriefSchema = z.strictObject({
  text: z.string(),
  version: z.number().int().positive(),
  expiresAt: z.iso.datetime(),
});

export const unfinishedBriefContract = {
  get: oc
    .route({ method: "POST", path: unfinishedBriefReadPath, summary: "Recover an unfinished brief" })
    .errors(contractErrors)
    .input(z.strictObject({}).optional())
    .output(
      z.strictObject({
        brief: unfinishedBriefSchema.nullable(),
        guidanceDismissed: z.boolean(),
        policy: onboardingPolicySchema,
      }),
    ),
  save: oc
    .route({ method: "POST", path: `${path}/save`, summary: "Save an unfinished brief" })
    .errors(contractErrors)
    .input(z.strictObject({ text: z.string(), expectedVersion: z.number().int().positive().nullable() }))
    .output(z.strictObject({ status: z.enum(["saved", "conflict"]), brief: unfinishedBriefSchema.nullable() })),
  guidance: oc
    .route({ method: "POST", path: `${path}/guidance`, summary: "Dismiss or reopen creation guidance" })
    .errors(contractErrors)
    .input(z.strictObject({ dismissed: z.boolean() }))
    .output(z.strictObject({ dismissed: z.boolean() })),
};
