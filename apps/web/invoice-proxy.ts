import { workspaceCookieAuthorization } from "@acme/auth";
import { safeFetch } from "@acme/http";
import { copyResponseHeaders } from "./proxy-headers.ts";

const invoicePdfPath = /^\/private\/billing\/invoices\/[\w-]+\/pdf$/u;
const invoiceResponseHeaders = [
  "content-type",
  "content-disposition",
  "cache-control",
  "pragma",
  "x-content-type-options",
  "retry-after",
  "x-request-id",
] as const;

type InvoiceTarget = { authorization: string; href: string } | Response;

function resolveInvoicePdfTarget(apiOrigin: string, request: Request): InvoiceTarget {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
  }
  const authorization = workspaceCookieAuthorization(request.headers.get("cookie") ?? undefined);
  if (authorization === undefined) return new Response(null, { status: 401 });
  const requestUrl = new URL(request.url);
  if (requestUrl.pathname.includes("%") || !invoicePdfPath.test(requestUrl.pathname)) {
    return new Response(null, { status: 404 });
  }
  const upstream = new URL(requestUrl.pathname, apiOrigin);
  if (upstream.origin !== new URL(apiOrigin).origin) return new Response(null, { status: 404 });
  return { authorization, href: upstream.href };
}

/** Proxies authenticated invoice PDF downloads from the API without exposing provider URLs. */
export async function forwardInvoicePdf(
  apiOrigin: string,
  deadlineMs: number,
  request: Request,
): Promise<Response> {
  const target = resolveInvoicePdfTarget(apiOrigin, request);
  if (target instanceof Response) return target;
  const method = request.method === "HEAD" ? "HEAD" : "GET";
  const result = await safeFetch(target.href, {
    method,
    headers: { authorization: target.authorization },
    raw: true,
    observe: true,
    maxAttempts: 1,
    deadlineMs,
  });
  if (result.isErr()) return new Response(null, { status: result.error.code === "TIMEOUT" ? 504 : 502 });
  const headers = copyResponseHeaders(result.value.headers, invoiceResponseHeaders);
  return new Response(result.value.bytes.byteLength === 0 ? null : new Uint8Array(result.value.bytes), {
    status: result.value.status,
    headers,
  });
}
