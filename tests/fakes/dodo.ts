import { createLocalHttpServerHarness } from "./local-http-server.ts";
import { billingCatalogFor, defaultLimits, defaultProviders, limitsFor } from "@acme/config";

function localProducts() {
  const products = new Map<string, { type: string } & Record<string, unknown>>();
  const { plans, packs } = billingCatalogFor();
  function terms({ usdCents, taxIncluded }: { usdCents: number; taxIncluded: boolean }) {
    return { price: usdCents, tax_inclusive: taxIncluded, currency: "USD" };
  }
  for (const { key, prices } of plans) {
    for (const price of prices) {
      products.set(`${key}-${price.intervalMonths}`, {
        type: "recurring_price",
        ...terms(price),
        payment_frequency_count: price.intervalMonths,
        payment_frequency_interval: "Month",
      });
    }
  }
  for (const pack of packs) {
    products.set(pack.key, { type: "one_time_price", ...terms(pack) });
  }
  return products;
}

export async function startDodo() {
  const products = localProducts();
  const overrides = new Map<string, Record<string, unknown>>();
  const requests: string[] = [];
  const apiKey = "offline-dodo";
  const server = createLocalHttpServerHarness();
  const apiBaseUrl = await server.start((req, res) => {
    const id = /^\/products\/([\w-]+)$/u.exec(req.url ?? "")?.[1] ?? "";
    requests.push(id);
    if (req.method !== "GET" || req.headers.authorization !== `Bearer ${apiKey}`) return res.writeHead(401).end();
    const price = products.get(id);
    if (!price) return res.writeHead(404).end();
    const body = { product_id: id, is_recurring: price.type === "recurring_price", price, ...overrides.get(id) };
    return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
  });
  const options = { ...limitsFor("http", defaultLimits), ...defaultProviders.dodo, apiBaseUrl, apiKey };
  return { options, requests, products, overrides, close: () => server.close() };
}
