import { defaultOnboardingPolicy } from "@acme/config";
import { expect, test } from "vitest";
import { privateRpcPrefix, unfinishedBriefContract, unfinishedBriefSchema } from "../../index.ts";

function requireSchema<T>(schema: T | undefined): T {
  if (schema === undefined) throw new Error("Expected contract procedure schema.");
  return schema;
}

const sampleBrief = {
  text: "Pitch deck for Q1 board meeting.",
  version: 2,
  expiresAt: "2027-01-09T09:00:00.000Z",
};

test("unfinishedBriefContract declares expected POST paths under privateRpcPrefix", () => {
  expect(unfinishedBriefContract.get["~orpc"].route.method).toBe("POST");
  expect(unfinishedBriefContract.get["~orpc"].route.path).toBe(`${privateRpcPrefix}/account/brief/get`);
  expect(unfinishedBriefContract.save["~orpc"].route.method).toBe("POST");
  expect(unfinishedBriefContract.save["~orpc"].route.path).toBe(`${privateRpcPrefix}/account/brief/save`);
  expect(unfinishedBriefContract.guidance["~orpc"].route.method).toBe("POST");
  expect(unfinishedBriefContract.guidance["~orpc"].route.path).toBe(`${privateRpcPrefix}/account/brief/guidance`);
});

test("unfinishedBriefSchema requires positive integer version and ISO datetime", () => {
  expect(unfinishedBriefSchema.parse(sampleBrief)).toEqual(sampleBrief);
  expect(unfinishedBriefSchema.safeParse({ ...sampleBrief, version: 0 }).success).toBe(false);
  expect(unfinishedBriefSchema.safeParse({ ...sampleBrief, version: 1.5 }).success).toBe(false);
  expect(unfinishedBriefSchema.safeParse({ ...sampleBrief, expiresAt: "not-a-date" }).success).toBe(false);
  expect(unfinishedBriefSchema.safeParse({ ...sampleBrief, extra: true }).success).toBe(false);
});

test("get, save, and guidance schemas enforce strict inputs and outputs", () => {
  const getInput = requireSchema(unfinishedBriefContract.get["~orpc"].inputSchema);
  expect(getInput.parse(undefined)).toBeUndefined();
  expect(getInput.parse({})).toEqual({});
  expect(getInput.safeParse({ id: "1" }).success).toBe(false);

  const getOutput = requireSchema(unfinishedBriefContract.get["~orpc"].outputSchema);
  expect(getOutput.parse({ brief: null, guidanceDismissed: true, policy: defaultOnboardingPolicy })).toEqual({
    brief: null,
    guidanceDismissed: true,
    policy: defaultOnboardingPolicy,
  });

  const saveInput = requireSchema(unfinishedBriefContract.save["~orpc"].inputSchema);
  expect(saveInput.parse({ text: "Draft", expectedVersion: null })).toEqual({
    text: "Draft",
    expectedVersion: null,
  });
  expect(saveInput.safeParse({ text: "Draft", expectedVersion: 0 }).success).toBe(false);

  const saveOutput = requireSchema(unfinishedBriefContract.save["~orpc"].outputSchema);
  expect(saveOutput.parse({ status: "saved", brief: sampleBrief })).toEqual({
    status: "saved",
    brief: sampleBrief,
  });
  expect(saveOutput.safeParse({ status: "deleted", brief: null }).success).toBe(false);

  const guidanceInput = requireSchema(unfinishedBriefContract.guidance["~orpc"].inputSchema);
  expect(guidanceInput.parse({ dismissed: false })).toEqual({ dismissed: false });
  expect(guidanceInput.safeParse({ dismissed: "yes" }).success).toBe(false);
});
