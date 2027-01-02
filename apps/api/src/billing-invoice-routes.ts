import { privateAccessErrors } from "@acme/api-contract";
import { fetchInvoicePdf, readPaymentForInvoice, type DodoSettings } from "@acme/billing";
import type { Database } from "@acme/db";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest, RawServerDefault } from "fastify";
import { Readable } from "node:stream";
import { z } from "zod";
import type { ApiRateLimits } from "./rate-limit.ts";

const billingInvoicePdfPrefix = "/private/billing/invoices";
const billingInvoicePdfRoute = `${billingInvoicePdfPrefix}/:paymentId/pdf`;

export function billingInvoicePdfPath(paymentId: string): string {
  return `${billingInvoicePdfPrefix}/${encodeURIComponent(paymentId)}/pdf`;
}

export type BillingInvoiceRoutesOptions = {
  database: Pick<Database, "withTenant">;
  dodo: DodoSettings | undefined;
  rateLimits?: Pick<ApiRateLimits, "limitSignedIn"> | undefined;
};

const paramsSchema = z.object({
  paymentId: z.string(),
});

const invoiceUnavailableBody = {
  code: "UPSTREAM_ERROR",
  message: "Invoice is temporarily unavailable. Try again.",
} as const;

function applyNoCacheHeaders(reply: FastifyReply) {
  reply
    .header("cache-control", "no-store, private")
    .header("pragma", "no-cache")
    .header("x-content-type-options", "nosniff");
}

function sendNotFound(reply: FastifyReply) {
  applyNoCacheHeaders(reply);
  return reply.code(404).send(privateAccessErrors.unavailable);
}

function sendUnavailable(request: FastifyRequest, reply: FastifyReply) {
  request.log.error({ errCode: invoiceUnavailableBody.code, requestId: request.id }, "Invoice download failed");
  applyNoCacheHeaders(reply);
  return reply.code(502).send(invoiceUnavailableBody);
}

async function* readWebStream(stream: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = stream.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      if (value.byteLength > 0) yield value;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

async function streamInvoicePdf(
  request: FastifyRequest,
  reply: FastifyReply,
  dodo: DodoSettings | undefined,
  paymentId: string,
) {
  if (dodo === undefined) return sendUnavailable(request, reply);
  const pdf = await fetchInvoicePdf(dodo, paymentId, AbortSignal.timeout(dodo.deadlineMs));
  if (pdf.status === "not_found") return sendNotFound(reply);
  if (pdf.status === "unavailable") return sendUnavailable(request, reply);
  applyNoCacheHeaders(reply);
  return reply
    .code(200)
    .header("content-type", pdf.contentType)
    .header("content-disposition", `attachment; filename="${pdf.filename}"`)
    .send(Readable.from(readWebStream(pdf.stream)));
}

/**
 * Registers `GET /private/billing/invoices/:paymentId/pdf`.
 * Streams the PDF from Dodo for a payment belonging to the signed-in owner without caching or redirecting to Dodo.
 * Missing, invalid, non-downloadable, and other tenants' payments return the exact same 404 body and status.
 */
export function registerBillingInvoiceRoutes<TLogger extends FastifyBaseLogger>(
  api: FastifyInstance<RawServerDefault, FastifyRequest["raw"], FastifyReply["raw"], TLogger>,
  options: BillingInvoiceRoutesOptions,
): void {
  api.get(billingInvoicePdfRoute, async (request, reply) => {
    const { principal } = request;
    if (principal === null) {
      applyNoCacheHeaders(reply);
      return reply.code(401).send(privateAccessErrors.unauthorized);
    }
    if (options.rateLimits && !(await options.rateLimits.limitSignedIn(request, reply, principal))) {
      return reply;
    }
    const parsedParams = paramsSchema.safeParse(request.params);
    if (!parsedParams.success) return sendNotFound(reply);
    const payment = await readPaymentForInvoice(options.database, principal.tenantId, parsedParams.data.paymentId);
    if (payment === undefined || !payment.canDownloadInvoice) return sendNotFound(reply);
    return streamInvoicePdf(request, reply, options.dodo, payment.paymentId);
  });
}
