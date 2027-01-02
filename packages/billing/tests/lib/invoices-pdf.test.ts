import type { IncomingMessage, ServerResponse } from "node:http";
import { expect, onTestFinished, test } from "vitest";
import { createLocalHttpServerHarness } from "../../../../tests/fakes/local-http-server.ts";
import { fetchInvoicePdf, type DodoSettings } from "../../index.ts";

const samplePdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n", "utf8");

async function readStreamBytes(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

type RouteHandler = (req: IncomingMessage, res: ServerResponse) => void;

async function finishAfterGate(gate: Promise<void>, res: ServerResponse): Promise<void> {
  await gate;
  res.end("second-chunk\n%%EOF\n");
}

function addSuccessPdfRoutes(routes: Map<string, RouteHandler>, secondChunkGate: Promise<void>) {
  routes.set("/invoices/payments/pay_ok", (_req, res) => {
    res.writeHead(200, { "content-type": "application/pdf; charset=binary" }).end(samplePdf);
  });
  routes.set("/invoices/payments/pay_stream_lazy", (_req, res) => {
    res.writeHead(200, { "content-type": "application/pdf" });
    res.flushHeaders();
    res.write("%PDF-1.4\nfirst-chunk\n");
    void finishAfterGate(secondChunkGate, res);
  });
  routes.set("/invoices/payments/pay_fragmented", (_req, res) => {
    res.writeHead(200, { "content-type": "application/pdf" });
    res.flushHeaders();
    res.write("%PD");
    globalThis.setTimeout(() => {
      res.end("F-1.4\nfragmented\n%%EOF\n");
    }, 10);
  });
}

function addFailurePdfRoutes(routes: Map<string, RouteHandler>) {
  routes.set("/invoices/payments/pay_missing", (_req, res) => {
    res.writeHead(404, { "content-type": "application/json" }).end('{"error":"not_found"}');
  });
  routes.set("/invoices/payments/pay_redirect", (_req, res) => {
    res.writeHead(302, { location: "https://evil.example/invoice.pdf" }).end();
  });
  routes.set("/invoices/payments/pay_html", (_req, res) => {
    res.writeHead(200, { "content-type": "text/html" }).end("<html>not a pdf</html>");
  });
  routes.set("/invoices/payments/pay_fake_pdf", (req, res) => {
    res.writeHead(200, { "content-type": "application/pdf" });
    res.flushHeaders();
    res.write("not-really-a-pdf");
    req.on("close", () => {
      res.end();
    });
  });
  routes.set("/invoices/payments/pay_short", (_req, res) => {
    res.writeHead(200, { "content-type": "application/pdf" }).end("%PD");
  });
}

function buildPdfRoutes(secondChunkGate: Promise<void>): Map<string, RouteHandler> {
  const routes = new Map<string, RouteHandler>();
  addSuccessPdfRoutes(routes, secondChunkGate);
  addFailurePdfRoutes(routes);
  return routes;
}

async function assertLazyPdfStream(dodo: DodoSettings, releaseSecondChunk: () => void) {
  const lazy = await fetchInvoicePdf(dodo, "pay_stream_lazy");
  expect(lazy.status).toBe("ok");
  if (lazy.status !== "ok") return;
  const reader = lazy.stream.getReader();
  try {
    const first = await reader.read();
    expect(first.done).toBe(false);
    expect(Buffer.from(first.value ?? []).toString("utf8")).toBe("%PDF-1.4\nfirst-chunk\n");
    releaseSecondChunk();
    const rest: Uint8Array[] = [];
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      rest.push(next.value);
    }
    expect(Buffer.concat(rest).toString("utf8")).toBe("second-chunk\n%%EOF\n");
  } finally {
    releaseSecondChunk();
  }
}

async function startPdfServer() {
  const seenRequests: { url: string | undefined; auth: string | undefined }[] = [];
  let releaseSecondChunk = () => {};
  const secondChunkGate = new Promise<void>((resolve) => {
    releaseSecondChunk = resolve;
  });
  const routes = buildPdfRoutes(secondChunkGate);
  const server = createLocalHttpServerHarness();
  const baseUrl = await server.start((req, res) => {
    seenRequests.push({ url: req.url, auth: req.headers.authorization });
    const handler = routes.get(req.url ?? "");
    if (handler) {
      handler(req, res);
      return;
    }
    res.writeHead(500, { "content-type": "application/json" }).end('{"error":"boom"}');
  });
  onTestFinished(() => {
    releaseSecondChunk();
    return server.close();
  });
  const failures: { code: string; status?: number | undefined }[] = [];
  const dodo: DodoSettings = {
    apiBaseUrl: baseUrl,
    apiKey: "secret-test-dodo-key",
    checkoutOrigin: "https://checkout.dodopayments.com",
    deadlineMs: 2_000,
    maxAttempts: 1,
    baseBackoffMs: 10,
    maxBackoffMs: 20,
    onFailure: (failure) => failures.push(failure),
  };
  return { dodo, seenRequests, failures, releaseSecondChunk };
}

test("fetchInvoicePdf streams PDF responses, rejects non-PDF without buffering, blocks redirects, and refuses invalid IDs", async () => {
  const { dodo, seenRequests, failures, releaseSecondChunk } = await startPdfServer();
  expect(await fetchInvoicePdf(dodo, "../escape")).toEqual({ status: "not_found" });
  expect(seenRequests).toEqual([]);
  const ok = await fetchInvoicePdf(dodo, "pay_ok");
  expect(ok.status).toBe("ok");
  if (ok.status === "ok") {
    expect([ok.contentType, ok.filename]).toEqual(["application/pdf", "invoice-pay_ok.pdf"]);
    expect(await readStreamBytes(ok.stream)).toEqual(samplePdf);
  }
  expect(seenRequests[0]).toEqual({ url: "/invoices/payments/pay_ok", auth: "Bearer secret-test-dodo-key" });
  await assertLazyPdfStream(dodo, releaseSecondChunk);
  const fragmented = await fetchInvoicePdf(dodo, "pay_fragmented");
  expect(fragmented.status).toBe("ok");
  if (fragmented.status === "ok") {
    expect((await readStreamBytes(fragmented.stream)).toString("utf8")).toBe("%PDF-1.4\nfragmented\n%%EOF\n");
  }
  expect(await fetchInvoicePdf(dodo, "pay_missing")).toEqual({ status: "not_found" });
  for (const id of ["pay_redirect", "pay_html", "pay_fake_pdf", "pay_short", "pay_500"]) {
    expect(await fetchInvoicePdf(dodo, id)).toEqual({ status: "unavailable" });
  }
  expect(failures).toEqual([
    { code: "UPSTREAM_ERROR", status: 302 },
    { code: "INVALID_RESPONSE", status: 200 },
    { code: "INVALID_RESPONSE", status: 200 },
    { code: "INVALID_RESPONSE", status: 200 },
    { code: "UPSTREAM_ERROR", status: 500 },
  ]);
});
