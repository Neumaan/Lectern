import { expect, test } from "vitest";
import { acceptSecondFactor, secondFactorCodes } from "./clerk-second-factor.ts";

test("accepts the authenticator code each time and an unspent backup code once per fixture", () => {
  const [first, second] = [{}, {}];
  const accept = (owner: object, strategy: string, code: string) =>
    acceptSecondFactor(new URLSearchParams({ strategy, code }), owner);
  expect(accept(first, "totp", "000000")).toBe(false);
  expect(accept(first, "backup_code", secondFactorCodes.authenticator)).toBe(false);
  expect(accept(first, "backup_code", secondFactorCodes.spentBackup)).toBe(false);
  expect(accept(first, "backup_code", secondFactorCodes.backup)).toBe(true);
  expect(accept(first, "backup_code", secondFactorCodes.backup)).toBe(false);
  expect(accept(second, "backup_code", secondFactorCodes.backup)).toBe(true);
  expect([1, 2].map(() => accept(first, "totp", secondFactorCodes.authenticator))).toEqual([true, true]);
});
