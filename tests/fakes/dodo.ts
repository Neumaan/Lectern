import type { IncomingMessage, ServerResponse } from "node:http";
import { billingCatalogFor, defaultLimits, defaultProviders, limitsFor } from "@acme/config";
import { createLocalHttpServerHarness } from "./local-http-server.ts";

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

function send(res: ServerResponse, status: number, body: object) {
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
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

export async function startDodo() {
  const products = localProducts();
  const overrides = new Map<string, Record<string, unknown>>();
  const failures = new Map<string, number>();
  const requests: string[] = [];
  const { hold, arrive, release } = requestGate();
  const apiKey = "offline-dodo";
  const server = createLocalHttpServerHarness();
  const answer = async (req: IncomingMessage, res: ServerResponse) => {
    const id = /^\/products\/([\w-]+)$/u.exec(req.url ?? "")?.[1] ?? "";
    requests.push(id);
    await arrive();
    const failure = failures.get(id);
    if (failure !== undefined) return send(res, failure, { code: "INTERNAL_SERVER_ERROR", message: "Offline." });
    if (req.method !== "GET" || req.headers.authorization !== `Bearer ${apiKey}`) {
      return send(res, 401, { code: "UNAUTHORIZED", message: "Unauthorized" });
    }
    const price = products.get(id);
    if (!price) return send(res, 404, { code: "NOT_FOUND", message: "Item not found" });
    return send(res, 200, { ...productBody(id, price), ...overrides.get(id) });
  };
  const apiBaseUrl = await server.start((req, res) => void answer(req, res));
  const options = { ...limitsFor("http", defaultLimits), ...defaultProviders.dodo, apiBaseUrl, apiKey };
  const billing = { dodo: options, catalogCheck: limitsFor("catalogCheck", defaultLimits) };
  const close = () => {
    release();
    return server.close();
  };
  return { options, billing, requests, products, overrides, failures, hold, close };
}
