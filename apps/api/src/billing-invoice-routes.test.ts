import { privateAccessErrors } from "@acme/api-contract";
import { createClerkWorkspaceAuth, type WorkspaceAuth } from "@acme/auth";
import type { DodoSettings } from "@acme/billing";
import { defaultProductSettings } from "@acme/config";
import type { Database } from "@acme/db";
import type { TenantId } from "@acme/ids";
import { createLogger } from "@acme/logger";
import Fastify, { LogController } from "fastify";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture, clerkFixtureProvider } from "../../../tests/fakes/clerk.ts";
import { createLocalHttpServerHarness } from "../../../tests/fakes/local-http-server.ts";
import { createAccountDirectory } from "./account-directory.ts";
import { billingInvoicePdfPath, registerBillingInvoiceRoutes } from "./billing-invoice-routes.ts";
import { loadOutboundBudgets } from "./outbound-budgets.ts";
import { createMemoryPublicSettingsStore } from "./public-settings-store.ts";
import { registerPrivateRoutes } from "./request-policy.ts";
import { createMigratedAppDatabase, exchangeBrowserSession } from "./tests/helpers.ts";

const origin = "https://app.example.test";
const samplePdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n", "utf8");
const secretKey = "secret-invoice-dodo-key";

async function seedPayment(
  database: Database,
  tenantId: TenantId,
  input: { paymentId: string; requestKey: string; status: string },
) {
  await database.withTenant(tenantId, async (tx) => {
    await tx.execute(
      "INSERT INTO app.billing_accounts (tenant_id) VALUES (app.current_tenant_id()) ON CONFLICT (tenant_id) DO NOTHING",
    );
    const [order] = await tx.execute<{ id: string }>(
      `INSERT INTO app.billing_orders (
          tenant_id, request_key, kind, offer_key, valid_days, usd_cents, tax_included, credits,
          dodo_product_id, settings_version, status, created_at, expires_at, settled_at
        )
        VALUES (
          app.current_tenant_id(), $1, 'pack', 'small', 365, 600, false, 100, 'pdt_small', 1, 'paid',
          '2026-12-01T10:00:00.000Z', '2026-12-01T11:00:00.000Z', '2026-12-01T10:00:00.000Z'
        )
        RETURNING id`,
      [input.requestKey],
    );
    if (order === undefined) throw new Error("Expected inserted order");
    await tx.execute(
      `INSERT INTO app.payments (
          tenant_id, dodo_payment_id, order_id, total_cents, tax_cents, currency, status, charged_at
        )
        VALUES (app.current_tenant_id(), $1, $2, 600, 0, 'USD', $3, '2026-12-01T10:00:00.000Z')`,
      [input.paymentId, order.id, input.status],
    );
  });
}

async function startFakeInvoiceDodoServer() {
  const dodoServer = createLocalHttpServerHarness();
  const dodoUrl = await dodoServer.start((req, res) => {
    if (req.url === "/invoices/payments/pay_owner_a") {
      res.writeHead(200, { "content-type": "application/pdf" }).end(samplePdf);
      return;
    }
    if (req.url === "/invoices/payments/pay_chunked_a") {
      res.writeHead(200, { "content-type": "application/pdf" });
      res.flushHeaders();
      res.write(samplePdf.subarray(0, 12));
      globalThis.setTimeout(() => {
        res.end(samplePdf.subarray(12));
      }, 5);
      return;
    }
    if (req.url === "/invoices/payments/pay_dodo_error") {
      res
        .writeHead(500, { "content-type": "application/json" })
        .end(JSON.stringify({ message: `leaked ${secretKey} from ${dodoUrl}` }));
      return;
    }
    res.writeHead(404, { "content-type": "application/json" }).end('{"error":"not_found"}');
  });
  onTestFinished(() => dodoServer.close());
  return dodoUrl;
}

function buildInvoiceDodoSettings(apiBaseUrl: string): DodoSettings {
  return {
    apiBaseUrl,
    apiKey: secretKey,
    checkoutOrigin: "https://checkout.dodopayments.com",
    deadlineMs: 2_000,
    maxAttempts: 1,
    baseBackoffMs: 10,
    maxBackoffMs: 20,
  };
}

async function setupInvoiceApi() {
  const dodoUrl = await startFakeInvoiceDodoServer();
  const { database } = await createMigratedAppDatabase();
  const first = clerkFixture(origin, "active", "invowner1", "user_inv_owner_1");
  const second = clerkFixture(origin, "active", "invowner2", "user_inv_owner_2");
  const store = createMemoryPublicSettingsStore(defaultProductSettings);
  const limits = loadOutboundBudgets({}).workspaceSession;
  const auth: WorkspaceAuth = createClerkWorkspaceAuth(
    { ...first.options, ...limits, now: first.now },
    clerkFixtureProvider(first, second),
    createAccountDirectory(database, store),
  );
  const api = Fastify({
    loggerInstance: createLogger({ write: () => undefined }),
    logController: new LogController({ disableRequestLogging: true }),
  });
  registerPrivateRoutes(api, auth);
  registerBillingInvoiceRoutes(api, { database, dodo: buildInvoiceDodoSettings(dodoUrl) });
  onTestFinished(() => api.close());
  await exchangeBrowserSession(api, first.browserToken);
  await exchangeBrowserSession(api, second.browserToken);
  const firstAccount = await database.resolveAccount({ provider: "clerk", subject: first.subject });
  const secondAccount = await database.resolveAccount({ provider: "clerk", subject: second.subject });
  if (!firstAccount || !secondAccount) throw new Error("Expected both fixture accounts");
  return { api, database, first, second, firstAccount, secondAccount, dodoUrl };
}

test("owner downloads own invoice PDF with no-cache and nosniff headers", async () => {
  const { api, database, first, firstAccount } = await setupInvoiceApi();
  await seedPayment(database, firstAccount.tenantId, {
    paymentId: "pay_owner_a",
    requestKey: "0199f0c0-0000-4000-8000-000000000101",
    status: "succeeded",
  });

  const response = await api.inject({
    method: "GET",
    url: billingInvoicePdfPath("pay_owner_a"),
    headers: { authorization: `Bearer ${first.workspaceToken}` },
  });

  expect(response.statusCode).toBe(200);
  expect(response.headers["content-type"]).toBe("application/pdf");
  expect(response.headers["content-disposition"]).toBe('attachment; filename="invoice-pay_owner_a.pdf"');
  expect(response.headers["cache-control"]).toBe("no-store, private");
  expect(response.headers.pragma).toBe("no-cache");
  expect(response.headers["x-content-type-options"]).toBe("nosniff");
  expect(response.headers.location).toBeUndefined();
  expect(response.rawPayload).toEqual(samplePdf);
}, 30_000);

test("streams multi-chunk invoice PDF responses through to the caller intact", async () => {
  const { api, database, first, firstAccount } = await setupInvoiceApi();
  await seedPayment(database, firstAccount.tenantId, {
    paymentId: "pay_chunked_a",
    requestKey: "0199f0c0-0000-4000-8000-000000000105",
    status: "succeeded",
  });

  const response = await api.inject({
    method: "GET",
    url: billingInvoicePdfPath("pay_chunked_a"),
    headers: { authorization: `Bearer ${first.workspaceToken}` },
  });

  expect(response.statusCode).toBe(200);
  expect(response.headers["content-type"]).toBe("application/pdf");
  expect(response.rawPayload).toEqual(samplePdf);
}, 30_000);

async function expectSameUnavailable404(
  api: Awaited<ReturnType<typeof setupInvoiceApi>>["api"],
  token: string,
  urls: readonly string[],
) {
  const responses = await Promise.all(
    urls.map((url) => api.inject({ method: "GET", url, headers: { authorization: `Bearer ${token}` } })),
  );
  const baseline = responses[0];
  for (const res of responses) {
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual(privateAccessErrors.unavailable);
    expect(res.body).toBe(baseline?.body);
  }
  return baseline?.body;
}

test("another owner's payment, missing payment, failed payment, and invalid ID return the exact same 404", async () => {
  const { api, database, first, second, firstAccount, secondAccount } = await setupInvoiceApi();
  await seedPayment(database, secondAccount.tenantId, {
    paymentId: "pay_owner_b",
    requestKey: "0199f0c0-0000-4000-8000-000000000102",
    status: "succeeded",
  });
  await seedPayment(database, firstAccount.tenantId, {
    paymentId: "pay_failed_a",
    requestKey: "0199f0c0-0000-4000-8000-000000000103",
    status: "failed",
  });

  const baselineBody = await expectSameUnavailable404(api, first.workspaceToken, [
    billingInvoicePdfPath("pay_nonexistent"),
    billingInvoicePdfPath("pay_owner_b"),
    billingInvoicePdfPath("pay_failed_a"),
    "/private/billing/invoices/..%2Fpay_owner_b/pdf",
    "/private/billing/invoices/pay%20bad/pdf",
  ]);
  const ownerBRes = await api.inject({
    method: "GET",
    url: billingInvoicePdfPath("pay_owner_b"),
    headers: { authorization: `Bearer ${second.workspaceToken}` },
  });
  // Dodo returns 404 for pay_owner_b in this fixture, proving owner B passed authorization and got the same 404.
  expect(ownerBRes.statusCode).toBe(404);
  expect(ownerBRes.body).toBe(baselineBody);
}, 30_000);

test("unauthenticated requests return 401", async () => {
  const { api } = await setupInvoiceApi();
  const response = await api.inject({
    method: "GET",
    url: billingInvoicePdfPath("pay_owner_a"),
  });
  expect(response.statusCode).toBe(401);
  expect(response.json()).toEqual(privateAccessErrors.unauthorized);
}, 30_000);

test("Dodo failure returns safe 502 without leaking key or URL", async () => {
  const { api, database, first, firstAccount, dodoUrl } = await setupInvoiceApi();
  await seedPayment(database, firstAccount.tenantId, {
    paymentId: "pay_dodo_error",
    requestKey: "0199f0c0-0000-4000-8000-000000000104",
    status: "succeeded",
  });

  const response = await api.inject({
    method: "GET",
    url: billingInvoicePdfPath("pay_dodo_error"),
    headers: { authorization: `Bearer ${first.workspaceToken}` },
  });

  expect(response.statusCode).toBe(502);
  expect(response.headers["cache-control"]).toBe("no-store, private");
  expect(response.headers.pragma).toBe("no-cache");
  expect(response.headers["x-content-type-options"]).toBe("nosniff");
  expect(response.json()).toEqual({
    code: "UPSTREAM_ERROR",
    message: "Invoice is temporarily unavailable. Try again.",
  });
  expect(response.body).not.toContain(secretKey);
  expect(response.body).not.toContain(dodoUrl);
  expect(response.body.toLowerCase()).not.toContain("dodo");
}, 30_000);
