import type { IncomingMessage, ServerResponse } from "node:http";
import { billingCatalogFor, defaultLimits, defaultProviders, limitsFor } from "@acme/config";
import { createDodoCheckout } from "./dodo-checkout.ts";
import { refuse, type DodoAnswer } from "./dodo-idempotency.ts";
import { createDodoRecords } from "./dodo-records.ts";
import { createLocalHttpServerHarness, readRequestBody } from "./local-http-server.ts";

type Price = { type: string } & Record<string, unknown>;

/**
 * A monthly or yearly price with every field Dodo requires. The subscription lasts 20 years, the longest period
 * Dodo accepts and the one it recommends for a plan that renews until it is cancelled.
 */
export function recurringPrice(price: number, interval: "Month" | "Year", count = 1) {
  return {
    type: "recurring_price",
    price,
    currency: "USD",
    tax_inclusive: false,
    payment_frequency_interval: interval,
    payment_frequency_count: count,
    subscription_period_interval: "Year",
    subscription_period_count: 20,
  };
}

export function oneTimePrice(price: number) {
  return { type: "one_time_price", price, currency: "USD", tax_inclusive: false };
}

/** The default catalog's prices by the product ID the local stack gives them, such as `starter-12` or `small`. */
function localProducts() {
  const products = new Map<string, Price>();
  const { plans, packs } = billingCatalogFor();
  for (const { key, prices } of plans) {
    for (const { intervalMonths, usdCents, taxIncluded } of prices) {
      const price = recurringPrice(usdCents, "Month", intervalMonths);
      products.set(`${key}-${intervalMonths}`, { ...price, tax_inclusive: taxIncluded });
    }
  }
  for (const { key, usdCents, taxIncluded } of packs) {
    products.set(key, { ...oneTimePrice(usdCents), tax_inclusive: taxIncluded });
  }
  return products;
}

/** The default catalog with every plan linked to its local product. Its packs stay unlinked and cannot be sold. */
export function sellablePlans() {
  const catalog = billingCatalogFor();
  const linked = catalog.plans.map((plan) => ({
    ...plan,
    prices: plan.prices.map((price) => ({ ...price, dodoProductId: `${plan.key}-${price.intervalMonths}` })),
  }));
  return { ...catalog, plans: linked };
}

// Source: https://docs.dodopayments.com/api-reference/products/get-products-1.md, API version 1.128.19.
function productBody(id: string, price: Price) {
  return {
    product_id: id,
    business_id: "bus_offline",
    brand_id: "bus_offline",
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    is_recurring: price.type !== "one_time_price",
    tax_category: "saas",
    price,
    pricing_mode: null,
    license_key_enabled: false,
    metadata: {},
    credit_entitlements: [],
    entitlements: [],
  };
}

function send(res: ServerResponse, { status, body, headers, rawBody }: DodoAnswer) {
  if (rawBody !== undefined) {
    res.writeHead(status, { "content-type": "application/octet-stream", ...headers }).end(rawBody);
    return;
  }
  res.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
}

/** Holds each request until `hold.until` of them wait together, so a test can prove how many run at once. */
function requestGate() {
  const waiting: (() => void)[] = [];
  const hold = { until: 1 };
  const release = () => {
    for (const go of waiting.splice(0)) go();
  };
  const arrive = () =>
    new Promise<void>((resolve) => {
      waiting.push(resolve);
      if (waiting.length >= hold.until) release();
    });
  return { hold, arrive, release };
}

/** Dodo's product reads, with prices, fields and failures a test can change by product ID. */
function createProducts() {
  const products = localProducts();
  const overrides = new Map<string, Record<string, unknown>>();
  const failures = new Map<string, number>();
  const requests: string[] = [];
  const { hold, arrive, release } = requestGate();
  const read = async (id: string): Promise<DodoAnswer> => {
    requests.push(id);
    await arrive();
    const failure = failures.get(id);
    if (failure !== undefined) return refuse(failure, "INTERNAL_SERVER_ERROR");
    const price = products.get(id);
    if (!price) return refuse(404, "NOT_FOUND", "Item not found");
    return { status: 200, body: { ...productBody(id, price), ...overrides.get(id) } };
  };
  return { shown: { products, overrides, failures, requests, hold }, read, release };
}

function routeGet(
  url: URL,
  read: (id: string) => Promise<DodoAnswer>,
  checkout: ReturnType<typeof createDodoCheckout>,
  records: ReturnType<typeof createDodoRecords>,
): Promise<DodoAnswer> {
  const { pathname, searchParams } = url;
  const exact = new Map<string, () => Promise<DodoAnswer>>([
    ["/customers", () => Promise.resolve(checkout.listCustomers(searchParams))],
    ["/payments", () => records.listPayments(searchParams)],
    ["/refunds", () => records.listRefunds()],
    ["/disputes", () => records.listDisputes()],
  ]);
  const direct = exact.get(pathname);
  if (direct !== undefined) return direct();
  const patterns: readonly [RegExp, (id: string) => Promise<DodoAnswer>][] = [
    [/^\/checkouts\/([\w-]+)$/u, (id) => checkout.readSession(id, [...records.payments.values()])],
    [/^\/subscriptions\/([\w-]+)$/u, records.readSubscription],
    [/^\/payments\/([\w-]+)$/u, records.readPayment],
    [/^\/invoices\/payments\/([\w-]+)$/u, records.readInvoicePdf],
    [/^\/products\/([\w-]+)$/u, read],
  ];
  for (const [pattern, handle] of patterns) {
    const id = pattern.exec(pathname)?.[1];
    if (id !== undefined) return handle(id);
  }
  return Promise.resolve(refuse(404, "NOT_FOUND", "Item not found"));
}

function routePatch(
  url: URL,
  text: string,
  checkout: ReturnType<typeof createDodoCheckout>,
  records: ReturnType<typeof createDodoRecords>,
): Promise<DodoAnswer> {
  const customerId = /^\/customers\/([\w-]+)$/u.exec(url.pathname)?.[1];
  if (customerId !== undefined) return checkout.patchCustomer(customerId, text);
  const subId = /^\/subscriptions\/([\w-]+)$/u.exec(url.pathname)?.[1];
  return subId === undefined
    ? Promise.resolve(refuse(404, "NOT_FOUND", "Item not found"))
    : records.patchSubscription(subId, text);
}

export async function startDodo() {
  const { shown, read, release } = createProducts();
  const checkout = createDodoCheckout(defaultProviders.dodo.checkoutOrigin, (id) => shown.products.has(id));
  const records = createDodoRecords(defaultProviders.dodo.checkoutOrigin);
  const apiKey = "offline-dodo";
  const server = createLocalHttpServerHarness();
  const answer = async (req: IncomingMessage): Promise<DodoAnswer> => {
    const url = new URL(req.url ?? "/", "http://dodo.test");
    const text = await readRequestBody(req);
    if (req.headers.authorization !== `Bearer ${apiKey}`) return refuse(401, "UNAUTHORIZED", "Unauthorized");
    if (req.method === "POST") {
      const key = typeof req.headers["idempotency-key"] === "string" ? req.headers["idempotency-key"] : undefined;
      const updateSubId = /^\/subscriptions\/([\w-]+)\/update-payment-method$/u.exec(url.pathname)?.[1];
      if (updateSubId !== undefined) return records.updatePaymentMethod(updateSubId, key, text);
      return (await checkout.change(url.pathname, key, text)) ?? refuse(404, "NOT_FOUND", "Item not found");
    }
    if (req.method === "PATCH") return routePatch(url, text, checkout, records);
    return routeGet(url, read, checkout, records);
  };
  const apiBaseUrl = await server.start((req, res) => void answer(req).then((reply) => send(res, reply)));
  const options = { ...limitsFor("http", defaultLimits), ...defaultProviders.dodo, apiBaseUrl, apiKey };
  const billing = {
    dodo: options,
    catalogCheck: limitsFor("catalogCheck", defaultLimits),
    checkout: limitsFor("checkout", defaultLimits),
    purchaseSync: limitsFor("purchaseSync", defaultLimits),
  };
  const close = () => {
    release();
    return server.close();
  };
  return { ...shown, options, billing, checkout, records, close };
}
