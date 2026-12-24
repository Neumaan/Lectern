import { expect, test } from "vitest";
import { privateAccessErrors, privateAuthorizationErrorSchema } from "../../index.ts";

test("the private session error omits private destination details", () => {
  expect(privateAuthorizationErrorSchema.parse(privateAccessErrors.unauthorized)).toEqual({
    code: "UNAUTHORIZED",
    message: "Authentication required.",
  });
  expect(
    privateAuthorizationErrorSchema.safeParse({ ...privateAccessErrors.unauthorized, path: "/app" }).success,
  ).toBe(false);
});
