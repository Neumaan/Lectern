import { configErrorPayloadSchema } from "@acme/api-contract";
import type { CatalogRefusal } from "@acme/billing";
import { CONFIG_BILLING_ACCEPT } from "@acme/config";
import { UpstreamFailure, ValidationFailure } from "@acme/errors";
import type { FastifyRequest } from "fastify";

/** An older staff page does not send this type, and its schemas refuse fields it does not know. */
export function acceptsBilling(request: FastifyRequest) {
  return request.headers.accept === CONFIG_BILLING_ACCEPT;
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
export function withCatalogRefusal<P extends object>(payload: P, error: unknown, request: FastifyRequest) {
  if (!(error instanceof CatalogRefusedError) || !acceptsBilling(request)) return payload;
  return configErrorPayloadSchema.parse({ ...payload, catalogRefusal: error.refusal });
}
