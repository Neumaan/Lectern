import { configErrorPayloadSchema } from "@acme/api-contract";
import type { CatalogRefusal } from "@acme/billing";
import { billingCatalogFor, CONFIG_BILLING_ACCEPT, type ProductSettings } from "@acme/config";
import { UpstreamFailure, ValidationFailure } from "@acme/errors";
import type { FastifyReply, FastifyRequest } from "fastify";

/** An older staff page does not send a profile type, and its schemas refuse fields it does not know. */
export function acceptsBilling(request: FastifyRequest) {
  const { accept } = request.headers;
  return accept === CONFIG_BILLING_ACCEPT;
}

export function requireRecommendedPlan(settings: ProductSettings) {
  const key = settings.marketing?.recommendedPlan;
  if (key == null || billingCatalogFor(settings).plans.some((plan) => plan.key === key)) return;
  throw new ValidationFailure({
    code: "VALIDATION_ERROR",
    fields: ["marketing"],
    issues: [{ path: "settings.marketing.recommendedPlan", message: "Choose a plan in the billing catalog." }],
  });
}

/** A settings change left unpublished because Dodo did not confirm the billing catalog. */
export class CatalogRefusedError extends Error {
  readonly refusal: CatalogRefusal;
  /** What a caller that does not know refusals is told. */
  readonly generic: UpstreamFailure | ValidationFailure;
  constructor(refusal: CatalogRefusal) {
    super("Dodo did not confirm the billing catalog.");
    this.name = "CatalogRefusedError";
    this.refusal = refusal;
    this.generic =
      refusal.reason === "price_mismatch"
        ? new ValidationFailure({ code: "VALIDATION_ERROR", fields: ["billing"] })
        : new UpstreamFailure({ code: "UPSTREAM_ERROR", retryable: true });
  }
}

/** Adds the reason a catalog was refused to the generic payload of a caller that accepts it. */
export function withCatalogRefusal<P extends object>(payload: P, error: unknown, reply: FastifyReply) {
  if (!(error instanceof CatalogRefusedError)) return payload;
  const vary = reply.getHeader("vary");
  reply.header("vary", vary ? String(vary) + ", Accept" : "Accept");
  if (!acceptsBilling(reply.request)) return payload;
  reply.type(CONFIG_BILLING_ACCEPT);
  return configErrorPayloadSchema.parse({ ...payload, catalogRefusal: error.refusal });
}
