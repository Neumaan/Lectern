type Attempt = {
  status: string;
  createdSessionId: string | null;
  supportedSecondFactors?: { strategy: string }[];
  attemptSecondFactor?: (params: { strategy: string; code: string }) => Promise<Attempt>;
};
type ApiError = { errors: { code: string }[] };

function apiError(code: string): ApiError {
  return { errors: [{ code }] };
}

/** A staff attempt that accepts authenticator code 135790, or backup code k7m2p9qa once. */
function staffAttempt(calls: string[]): Attempt {
  const unspent = new Set(["totp:135790", "backup_code:k7m2p9qa"]);
  return {
    status: "needs_second_factor",
    createdSessionId: null,
    supportedSecondFactors: [{ strategy: "totp" }, { strategy: "backup_code" }],
    attemptSecondFactor({ strategy, code }) {
      calls.push(`second:${strategy}:${code}`);
      if (code === "999999") return Promise.reject(apiError("internal_clerk_error"));
      if (!unspent.has(`${strategy}:${code}`)) return Promise.reject(apiError("form_code_incorrect"));
      if (strategy === "backup_code") unspent.delete(`${strategy}:${code}`);
      return Promise.resolve({ status: "complete", createdSessionId: "sess_staff" });
    },
  };
}

function fixtureSignIn(calls: string[]) {
  const signIn = {
    status: "needs_first_factor",
    supportedFirstFactors: [{ strategy: "email_code", emailAddressId: "idn_fixture" }],
    prepareFirstFactor(params: { strategy: string; emailAddressId: string }) {
      calls.push(`prepare:${params.strategy}:${params.emailAddressId}`);
      return Promise.resolve(signIn);
    },
    attemptFirstFactor(params: { strategy: string; code: string }): Promise<Attempt> {
      calls.push(`attempt:${params.code}`);
      if (params.code === "424242")
        return Promise.resolve({ status: "complete", createdSessionId: "sess_fixture" });
      if (params.code === "303030") return Promise.resolve(staffAttempt(calls));
      if (params.code === "202020")
        return Promise.resolve({ status: "needs_second_factor", createdSessionId: null });
      const code = { "111111": "verification_expired", "999999": "internal_clerk_error" }[params.code];
      return Promise.reject(apiError(code ?? "form_code_incorrect"));
    },
  };
  return signIn;
}

/** Deterministic stand-in for the Clerk browser client's email-code sign-in resource. */
export function clerkBrowserFixture(options: { approved?: string; token?: string | null } = {}) {
  const approved = options.approved ?? "tester@lectern.test";
  const calls: string[] = [];
  const signIn = fixtureSignIn(calls);
  let active: string | undefined;
  const create = (params: { strategy: string; identifier: string }) => {
    calls.push(`create:${params.strategy}:${params.identifier}`);
    if (active !== undefined) return Promise.reject(apiError("session_exists"));
    if (params.identifier === "offline@lectern.test") return Promise.reject(new TypeError("Failed to fetch"));
    return params.identifier === approved
      ? Promise.resolve(signIn)
      : Promise.reject(apiError("form_identifier_not_found"));
  };
  const sessionToken = options.token === undefined ? "browser-session" : options.token;
  return {
    calls,
    clerk: {
      client: { signIn: { create } },
      setActive(params: { session: string }) {
        calls.push(`activate:${params.session}`);
        active = params.session;
        return Promise.resolve();
      },
      signOut(callback: () => void) {
        if (active !== undefined) calls.push(`sign-out:${active}`);
        active = undefined;
        callback();
        return Promise.resolve();
      },
      get session() {
        return active === undefined ? null : { getToken: () => Promise.resolve(sessionToken) };
      },
    },
  };
}
