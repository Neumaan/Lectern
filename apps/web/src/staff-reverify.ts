import { createClerkSecondFactorReverification } from "@acme/auth-browser";
import { SIGN_IN_SESSION_REVERIFY_PATH } from "@acme/config";
import { safeFetch } from "@acme/http";
import type { ReverifySecondFactor } from "./staff-console-feedback.tsx";

declare const __CLERK_PUBLISHABLE_KEY__: string;
declare const __SIGN_IN_CLERK_DEADLINE_MS__: number;
declare const __SIGN_IN_HANDOFF_DEADLINE_MS__: number;

let reverify: ReturnType<typeof createClerkSecondFactorReverification> | undefined;

export const reverifyStaffSecondFactor: ReverifySecondFactor = async (code) => {
  reverify ??= createClerkSecondFactorReverification(__CLERK_PUBLISHABLE_KEY__, {
    deadlineMs: __SIGN_IN_CLERK_DEADLINE_MS__,
  });
  const proof = await reverify(code);
  if (proof.kind !== "verified") return { kind: proof.kind };
  const result = await safeFetch(new URL(SIGN_IN_SESSION_REVERIFY_PATH, window.location.origin).href, {
    method: "POST",
    headers: { authorization: `Bearer ${proof.token}` },
    empty: true,
    maxAttempts: 1,
    deadlineMs: __SIGN_IN_HANDOFF_DEADLINE_MS__,
  });
  if (result.isOk()) return { kind: "verified" };
  return { kind: result.error.code === "RATE_LIMITED" ? "rate-limited" : "unavailable" };
};
