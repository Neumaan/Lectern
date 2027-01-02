import { safeFetch } from "@acme/http";
import type { DodoSettings } from "./dodo-client.ts";
import { safeDodoId } from "./dodo-records.ts";

export type InvoicePdfResult =
  | { status: "ok"; contentType: "application/pdf"; filename: string; stream: ReadableStream<Uint8Array> }
  | { status: "not_found" }
  | { status: "unavailable" };

const pdfMagicBytes = [0x25, 0x50, 0x44, 0x46, 0x2d] as const;

function hasPdfContentType(headers: Headers): boolean {
  const mediaType = (headers.get("content-type") ?? "").split(";", 1)[0]?.trim().toLowerCase();
  return mediaType === "application/pdf";
}

function hasPdfMagicHeader(chunks: readonly Uint8Array[]): boolean {
  let offset = 0;
  for (const chunk of chunks) {
    for (const byte of chunk) {
      if (byte !== pdfMagicBytes[offset]) return false;
      offset += 1;
      if (offset === pdfMagicBytes.length) return true;
    }
  }
  return false;
}

async function cancelQuietly(target: { cancel: () => Promise<void> } | null): Promise<void> {
  if (target === null) return;
  try {
    await target.cancel();
  } catch {
    // Best-effort abort so an invalid upstream response does not stay open or get buffered.
  }
}

async function peekPdfHeader(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<Uint8Array[] | undefined> {
  const peeked: Uint8Array[] = [];
  let peekedLength = 0;
  try {
    while (peekedLength < pdfMagicBytes.length) {
      const { done, value } = await reader.read();
      if (done) {
        reader.releaseLock();
        return undefined;
      }
      if (value.byteLength === 0) continue;
      peeked.push(value);
      peekedLength += value.byteLength;
    }
  } catch {
    await cancelQuietly(reader);
    reader.releaseLock();
    return undefined;
  }
  if (!hasPdfMagicHeader(peeked)) {
    await cancelQuietly(reader);
    reader.releaseLock();
    return undefined;
  }
  return peeked;
}

function createPrependedStream(
  peeked: readonly Uint8Array[],
  reader: ReadableStreamDefaultReader<Uint8Array>,
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of peeked) controller.enqueue(chunk);
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          reader.releaseLock();
          controller.close();
          return;
        }
        controller.enqueue(value);
      } catch (error) {
        reader.releaseLock();
        controller.error(error);
      }
    },
    async cancel(reason) {
      try {
        await reader.cancel(reason);
      } finally {
        reader.releaseLock();
      }
    },
  });
}

async function openValidatedPdfStream(
  body: ReadableStream<Uint8Array> | null,
): Promise<ReadableStream<Uint8Array> | undefined> {
  if (body === null) return undefined;
  const reader = body.getReader();
  const peeked = await peekPdfHeader(reader);
  return peeked === undefined ? undefined : createPrependedStream(peeked, reader);
}

async function validateInvoiceResponse(
  dodo: DodoSettings,
  paymentId: string,
  response: { status: number; headers: Headers; body: ReadableStream<Uint8Array> | null },
): Promise<InvoicePdfResult> {
  const { status, headers, body } = response;
  if (status === 404) {
    await cancelQuietly(body);
    return { status: "not_found" };
  }
  if (status !== 200) {
    await cancelQuietly(body);
    dodo.onFailure?.({ code: "UPSTREAM_ERROR", status });
    return { status: "unavailable" };
  }
  if (!hasPdfContentType(headers)) {
    await cancelQuietly(body);
    dodo.onFailure?.({ code: "INVALID_RESPONSE", status });
    return { status: "unavailable" };
  }
  const stream = await openValidatedPdfStream(body);
  if (stream === undefined) {
    dodo.onFailure?.({ code: "INVALID_RESPONSE", status });
    return { status: "unavailable" };
  }
  return { status: "ok", contentType: "application/pdf", filename: `invoice-${paymentId}.pdf`, stream };
}

/**
 * Streams an invoice PDF from Dodo without following redirects or exposing any Dodo URL, key, or error body.
 * Source: https://docs.dodopayments.com/api-reference/invoices/get-payment-invoice.md
 */
export async function fetchInvoicePdf(
  dodo: DodoSettings,
  paymentId: string,
  signal?: AbortSignal,
): Promise<InvoicePdfResult> {
  if (!safeDodoId(paymentId)) return { status: "not_found" };
  const baseUrl = dodo.apiBaseUrl.replace(/\/$/u, "");
  const result = await safeFetch(`${baseUrl}/invoices/payments/${paymentId}`, {
    method: "GET",
    stream: true,
    observe: true,
    deadlineMs: dodo.deadlineMs,
    maxAttempts: dodo.maxAttempts,
    baseBackoffMs: dodo.baseBackoffMs,
    maxBackoffMs: dodo.maxBackoffMs,
    headers: { authorization: `Bearer ${dodo.apiKey}`, accept: "application/pdf" },
    ...(signal === undefined ? {} : { signal }),
  });
  if (result.isErr()) {
    const { error } = result;
    dodo.onFailure?.({ code: error.code, status: "status" in error ? error.status : undefined });
    return { status: "unavailable" };
  }
  return validateInvoiceResponse(dodo, paymentId, result.value);
}
