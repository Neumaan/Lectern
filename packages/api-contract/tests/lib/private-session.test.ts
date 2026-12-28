import { expect, test } from "vitest";
import {
  privateAccessErrors,
  privateAuthorizationErrorSchema,
  privateSessionExchangePath,
  privateSessionGrantSchema,
  privateSessionRenewGrantSchema,
  privateSessionRenewPath,
  privateSessionRevokeAllPath,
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
  expect(privateSessionRenewPath).toBe("/private/session/renew");
  expect(privateSessionRevokePath).toBe("/private/session/revoke");
  expect(privateSessionRevokeAllPath).toBe("/private/session/revoke-all");
  expect(
    privateSessionRenewGrantSchema.parse({
      token: "renewed",
      expiresAt: "2026-12-28T18:00:00.000Z",
      maxAgeSeconds: 604_800,
    }),
  ).toEqual({ token: "renewed", expiresAt: "2026-12-28T18:00:00.000Z", maxAgeSeconds: 604_800 });
  expect(
    privateSessionRenewGrantSchema.safeParse({
      token: "renewed",
      expiresAt: "not-a-date",
      maxAgeSeconds: 604_800,
    }).success,
  ).toBe(false);
  expect(
    privateSessionRenewGrantSchema.safeParse({
      token: "renewed",
      expiresAt: "2026-12-28T18:00:00.000Z",
      maxAgeSeconds: 0,
    }).success,
  ).toBe(false);
  expect(
    privateSessionRenewGrantSchema.safeParse({
      token: "renewed",
      expiresAt: "2026-12-28T18:00:00.000Z",
      maxAgeSeconds: 604_800,
      sid: "sess_1",
    }).success,
  ).toBe(false);
});
