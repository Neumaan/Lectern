import { UpstreamFailure } from "@acme/errors";
import { z } from "zod";
import { requestDodo, type DodoSettings } from "./dodo-client.ts";

const sessionSchema = z
  .object({
    id: z.string().min(1).max(255),
    expires_at: z.iso.datetime({ offset: true }),
    payment_id: z.string().min(1).max(200).nullish(),
    payment_status: z.string().min(1).max(64).nullish(),
  })
  .transform((session) => ({
    id: session.id,
    expiresAt: new Date(session.expires_at),
    paymentId: session.payment_id ?? undefined,
    paymentStatus: session.payment_status ?? undefined,
  }));
export type CheckoutSession = z.infer<typeof sessionSchema>;

/** Source: https://docs.dodopayments.com/api-reference/checkout-sessions/get-checkouts.md */
export async function readCheckoutSession(
  dodo: DodoSettings,
  sessionId: string,
): Promise<CheckoutSession | undefined> {
  if (!/^[\w-]+$/u.test(sessionId)) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
  const result = await requestDodo(dodo, { path: `/checkouts/${sessionId}`, schema: sessionSchema });
  if (result.isErr()) {
    if (result.error.code === "UPSTREAM_ERROR" && result.error.status === 404) return undefined;
    throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
  }
  const session = result.value;
  if (session.id !== sessionId) throw new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
  return session;
}
