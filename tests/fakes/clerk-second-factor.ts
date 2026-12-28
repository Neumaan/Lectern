/** An approved staff member with an authenticator app and backup codes enrolled. Customers never enroll. */
export const staffTester = "staff@lectern.test";
/** The staff member's current authenticator-app code, an unspent backup code and one spent in an earlier sign-in. */
export const secondFactorCodes = { authenticator: "135790", backup: "k7m2p9qa", spentBackup: "u4t6y1zc" } as const;
export const staffSecondFactors = [{ strategy: "totp" }, { strategy: "backup_code" }];

const spentBy = new WeakMap<object, Set<string>>();

/** Accepts the authenticator code, or the unspent backup code once per fixture `owner`. */
export function acceptSecondFactor(form: URLSearchParams, owner: object) {
  const spent = spentBy.get(owner) ?? new Set<string>();
  spentBy.set(owner, spent);
  const code = form.get("code") ?? "";
  if (form.get("strategy") === "totp") return code === secondFactorCodes.authenticator;
  if (form.get("strategy") !== "backup_code" || code !== secondFactorCodes.backup || spent.has(code)) return false;
  spent.add(code);
  return true;
}
