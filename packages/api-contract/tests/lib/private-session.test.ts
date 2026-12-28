import { expect, test } from "vitest";
import {
  privateAccessErrors,
  privateAuthorizationErrorSchema,
  privateSessionExchangePath,
  privateSessionGrantSchema,
  privateSessionRevokePath,
} from "../../index.ts";

test("the private session error omits private destination details", () => {
  expect(privateAuthorizationErrorSchema.parse(privateAccessErrors.unauthorized)).toEqual({
    code: "UNAUTHORIZED",
    message: "Authentication required.",
  });
  expect(
    privateAuthorizationErrorSchema.safeParse({ ...privateAccessErrors.unauthorized, path: "/app" }).success,
  ).toBe(false);
});

test("a workspace session grant carries only the cookie token and its lifetime", () => {
  expect(privateSessionGrantSchema.parse({ token: "minted", maxAgeSeconds: 28_800 })).toEqual({
    token: "minted",
    maxAgeSeconds: 28_800,
  });
  expect(privateSessionGrantSchema.safeParse({ token: "minted", maxAgeSeconds: 0 }).success).toBe(false);
  expect(privateSessionGrantSchema.safeParse({ token: "minted", maxAgeSeconds: 60, sid: "sess_1" }).success).toBe(
    false,
  );
  expect(privateSessionExchangePath).toBe("/private/session/exchange");
  expect(privateSessionRevokePath).toBe("/private/session/revoke");
});
