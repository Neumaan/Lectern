import { workspaceSessionCookie } from "@acme/auth";
import { afterEach, expect, test } from "vitest";
import { createFetchHarness } from "../../tests/fakes/fetch-harness.ts";
import { forwardInvoicePdf } from "./invoice-proxy.ts";
import { apiOrigin, signedInCookie, workspace } from "./tests/server-helpers.ts";

const fetchHarness = createFetchHarness();
const invoicePath = "/private/billing/invoices/pay_123/pdf";

afterEach(() => {
  fetchHarness.reset();
  fetchHarness.restore();
});

function invoiceRequest(path: string, init: RequestInit = {}) {
  return new Request(`${workspace}${path}`, init);
}

test("rejects non-GET and non-HEAD methods without calling upstream", async () => {
  fetchHarness.install();
  const reply = await forwardInvoicePdf(
    apiOrigin,
    500,
    invoiceRequest(invoicePath, { method: "POST", headers: { cookie: signedInCookie } }),
  );
  expect(reply.status).toBe(405);
  expect(reply.headers.get("allow")).toBe("GET, HEAD");
  expect(fetchHarness.callCount).toBe(0);
});

test("rejects requests with missing or malformed session cookies", async () => {
  fetchHarness.install();
  const missing = await forwardInvoicePdf(apiOrigin, 500, invoiceRequest(invoicePath));
  const duplicate = await forwardInvoicePdf(
    apiOrigin,
    500,
    invoiceRequest(invoicePath, {
      headers: { cookie: `${workspaceSessionCookie}=one; ${workspaceSessionCookie}=two` },
    }),
  );
  expect([missing.status, duplicate.status]).toEqual([401, 401]);
  expect(fetchHarness.callCount).toBe(0);
});

test("rejects percent-encoded and invalid invoice PDF paths with 404", async () => {
  fetchHarness.install();
  const invalidPaths = [
    "/private/billing/invoices/pay%2F123/pdf",
    "/private/billing/invoices/pay..123/pdf",
    "/private/billing/invoices/pay_123/html",
    "/private/billing/overview",
  ];
  const statuses: number[] = [];
  for (const path of invalidPaths) {
    const reply = await forwardInvoicePdf(
      apiOrigin,
      500,
      invoiceRequest(path, { headers: { cookie: signedInCookie } }),
    );
    statuses.push(reply.status);
  }
  expect(statuses).toEqual([404, 404, 404, 404]);
  expect(fetchHarness.callCount).toBe(0);
});

test("forwards valid GET PDF request, allowlists headers, and strips provider headers", async () => {
  const seen: { url: string; method: string; auth: string | null }[] = [];
  const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
  fetchHarness.respondWith((input, init) => {
    const req = new Request(input, init);
    seen.push({ url: req.url, method: req.method, auth: req.headers.get("authorization") });
    return new Response(pdfBytes, {
      status: 200,
      headers: {
        "content-type": "application/pdf",
        "content-disposition": 'attachment; filename="invoice.pdf"',
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        "x-request-id": "req-inv-1",
        "x-provider-url": "https://provider.example/secret",
        "set-cookie": "upstream=bad",
      },
    });
  });
  fetchHarness.install();

  const reply = await forwardInvoicePdf(
    apiOrigin,
    500,
    invoiceRequest(invoicePath, { headers: { cookie: signedInCookie } }),
  );
  expect(seen).toEqual([{ url: `${apiOrigin}${invoicePath}`, method: "GET", auth: "Bearer session-token" }]);
  expect(reply.status).toBe(200);
  expect(reply.headers.get("content-type")).toBe("application/pdf");
  expect(reply.headers.get("content-disposition")).toBe('attachment; filename="invoice.pdf"');
  expect(reply.headers.get("x-request-id")).toBe("req-inv-1");
  expect(reply.headers.get("x-provider-url")).toBeNull();
  expect(reply.headers.get("set-cookie")).toBeNull();
  expect(new Uint8Array(await reply.arrayBuffer())).toEqual(pdfBytes);
});

test("forwards HEAD request and returns null body when upstream bytes are empty", async () => {
  let seenMethod: string | undefined;
  fetchHarness.respondWith((input, init) => {
    seenMethod = new Request(input, init).method;
    return new Response(null, { status: 200, headers: { "content-type": "application/pdf" } });
  });
  fetchHarness.install();

  const reply = await forwardInvoicePdf(
    apiOrigin,
    500,
    invoiceRequest(invoicePath, { method: "HEAD", headers: { cookie: signedInCookie } }),
  );
  expect(seenMethod).toBe("HEAD");
  expect(reply.status).toBe(200);
  expect(reply.body).toBeNull();
});

test("maps upstream connection failure to 502 and timeout to 504", async () => {
  fetchHarness.respondWith(() => Promise.reject(new TypeError("offline")));
  fetchHarness.install();
  const offline = await forwardInvoicePdf(
    apiOrigin,
    500,
    invoiceRequest(invoicePath, { headers: { cookie: signedInCookie } }),
  );
  expect(offline.status).toBe(502);

  fetchHarness.respondWith(
    (_input, init) =>
      new Promise((_resolve, reject) => {
        if (init?.signal?.aborted) {
          reject(init.signal.reason);
          return;
        }
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      }),
  );
  const timedOut = await forwardInvoicePdf(
    apiOrigin,
    10,
    invoiceRequest(invoicePath, { headers: { cookie: signedInCookie } }),
  );
  expect(timedOut.status).toBe(504);
});
