import { expect, test } from "vitest";
import {
  accountProfileLinkedMethodSchema,
  privateAccessErrors,
  privateAuthorizationErrorSchema,
  privateSessionExchangePath,
  privateSessionGrantSchema,
  privateSessionRenewFailureHeader,
  privateSessionRenewFailureSchema,
  privateSessionRenewGrantSchema,
  privateSessionRenewPath,
  privateSessionRevokeAllPath,
  privateSessionRevokePath,
  readinessResponseSchema,
  readinessUnavailableResponseSchema,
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
  expect(privateSessionRenewPath).toBe("/private/session/renew");
  expect(privateSessionRevokePath).toBe("/private/session/revoke");
  expect(privateSessionRevokeAllPath).toBe("/private/session/revoke-all");
});

test("a renewed workspace session grant validates expiry and rejects extra fields", () => {
  const valid = { token: "renewed", expiresAt: "2026-12-28T18:00:00.000Z", maxAgeSeconds: 604_800 };
  expect(privateSessionRenewGrantSchema.parse(valid)).toEqual(valid);
  expect(privateSessionRenewGrantSchema.safeParse({ ...valid, expiresAt: "not-a-date" }).success).toBe(false);
  expect(privateSessionRenewGrantSchema.safeParse({ ...valid, maxAgeSeconds: 0 }).success).toBe(false);
  expect(privateSessionRenewGrantSchema.safeParse({ ...valid, sid: "sess_1" }).success).toBe(false);
  expect(privateSessionRenewFailureHeader).toBe("x-session-renew-failure");
  expect(privateSessionRenewFailureSchema.parse("max_age_reached")).toBe("max_age_reached");
  expect(privateSessionRenewFailureSchema.parse("staff_non_renewable")).toBe("staff_non_renewable");
});

test("validates readiness responses and linked sign-in method schema", () => {
  expect(readinessResponseSchema.parse({ status: "ready" })).toEqual({ status: "ready" });
  expect(readinessResponseSchema.safeParse({ status: "unavailable" }).success).toBe(false);
  expect(readinessUnavailableResponseSchema.parse({ status: "unavailable" })).toEqual({
    status: "unavailable",
  });
  expect(readinessUnavailableResponseSchema.safeParse({ status: "ready" }).success).toBe(false);
  expect(accountProfileLinkedMethodSchema.parse("email")).toBe("email");
  expect(accountProfileLinkedMethodSchema.parse("google")).toBe("google");
  expect(accountProfileLinkedMethodSchema.safeParse("github").success).toBe(false);
});
