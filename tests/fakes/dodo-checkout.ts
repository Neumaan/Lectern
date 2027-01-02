import { z } from "zod";
import { createIdempotencyKeys, refuse, type DodoAnswer } from "./dodo-idempotency.ts";

// Source: https://docs.dodopayments.com/api-reference/metadata.md
const metadata = z.record(z.string().max(40), z.union([z.string().max(500), z.number(), z.boolean()]));
// Source: https://docs.dodopayments.com/features/customers.md, "Email address rules"
const email = z.string().regex(/^[\x21-\x3F\x41-\x7E]+@[a-z\d.-]+\.[a-z][a-z\d-]+$/iu);
// Source: https://docs.dodopayments.com/api-reference/customers/create-customer.md, API version 1.128.19.
const newCustomer = z.strictObject({ email, name: z.string(), metadata: metadata.optional() });
// Source: https://docs.dodopayments.com/api-reference/checkout-sessions/create.md, with the fields Lectern sends.
const newSession = z.strictObject({
  product_cart: z.array(z.strictObject({ product_id: z.string(), quantity: z.int().min(0) })).length(1),
  customer: z.strictObject({ customer_id: z.string() }),
  billing_currency: z.literal("USD"),
  return_url: z.url(),
  cancel_url: z.url(),
  session_expires_in_minutes: z.int().min(15).max(1_440),
  metadata,
  feature_flags: z.strictObject({
    allow_currency_selection: z.boolean(),
    allow_customer_editing_email: z.boolean(),
    allow_discount_code: z.boolean(),
  }),
});

function customerBody(id: string, input: z.infer<typeof newCustomer>, createdAt: string) {
  return {
    customer_id: id,
    business_id: "bus_offline",
    created_at: createdAt,
    phone_number: null,
    preferred_locale: null,
    blocked_at: null,
    blocklist_entry_id: null,
    metadata: {},
    ...input,
  };
}

type SessionEntry = {
  url: string;
  request: z.infer<typeof newSession>;
  createdAt: Date;
  expiresAt: Date;
};

function buildSessionEntry(
  origin: string,
  id: string,
  input: z.infer<typeof newSession>,
  now: Date,
): SessionEntry {
  const url = `${origin}/session/${id}`;
  return {
    url,
    request: input,
    createdAt: new Date(now.getTime()),
    expiresAt: new Date(now.getTime() + input.session_expires_in_minutes * 60_000),
  };
}

function sessionCreatedAnswer(id: string, url: string): DodoAnswer {
  return {
    status: 200,
    body: {
      session_id: id,
      checkout_url: url,
      client_secret: null,
      payment_id: null,
      publishable_key: null,
    },
  };
}

/** The customers and sessions a shop holds, and the requests that add to them. */
function createRecords(checkoutOrigin: string, sells: (productId: string) => boolean) {
  const clock = { now: new Date("2026-12-30T09:00:00.000Z") };
  const page = { origin: checkoutOrigin };
  /** Part of every ID, so that tests which share a database can keep their references apart. */
  const ids = { label: "offline" };
  const customers = new Map<string, ReturnType<typeof customerBody>>();
  const sessions = new Map<string, SessionEntry>();

  function createCustomer(body: unknown): DodoAnswer {
    const input = newCustomer.safeParse(body);
    if (!input.success) return refuse(422, "INVALID_REQUEST_BODY");
    const id = `cus_${ids.label}_${customers.size + 1}`;
    const customer = customerBody(id, input.data, clock.now.toISOString());
    customers.set(id, customer);
    return { status: 200, body: customer };
  }
  function createSession(body: unknown): DodoAnswer {
    const input = newSession.safeParse(body);
    if (!input.success) return refuse(422, "INVALID_REQUEST_BODY");
    const { product_cart: cart, customer } = input.data;
    if (!customers.has(customer.customer_id) || !cart.every((item) => sells(item.product_id))) {
      return refuse(404, "NOT_FOUND");
    }
    const id = `cks_${ids.label}_${sessions.size + 1}`;
    const entry = buildSessionEntry(page.origin, id, input.data, clock.now);
    sessions.set(id, entry);
    return sessionCreatedAnswer(id, entry.url);
  }
  const operations = new Map([
    ["/customers", createCustomer],
    ["/checkouts", createSession],
  ]);
  return { shown: { clock, page, ids, customers, sessions }, operations };
}

/** Holds the answers of a path back until the returned function runs, as a slow network would. */
export function createPauseGate() {
  const paused = new Map<string, Promise<void>>();
  const pause = (path: string) => {
    const { promise, resolve } = Promise.withResolvers<undefined>();
    paused.set(path, promise);
    return () => {
      paused.delete(path);
      resolve(undefined);
    };
  };
  const wait = async (path: string) => {
    await paused.get(path);
  };
  return { pause, wait };
}

/** What a test makes go wrong, by path. */
function createFaults() {
  /** Answers a change with this status without running it. */
  const refusals = new Map<string, number>();
  /** Runs a change and loses its result, which its key reports from then on. */
  const losses = new Set<string>();
  const { pause, wait } = createPauseGate();
  const answerWith = async (path: string, run: () => DodoAnswer): Promise<DodoAnswer> => {
    const refusal = refusals.get(path);
    const answer = refusal === undefined ? run() : refuse(refusal, "UNKNOWN_ERROR");
    await wait(path);
    return losses.delete(path) ? refuse(409, "IDEMPOTENCY_OUTCOME_UNKNOWN") : answer;
  };
  return { shown: { refusals, losses, pause }, answerWith };
}

type CheckoutRecords = ReturnType<typeof createRecords>["shown"];
type CheckoutFaults = ReturnType<typeof createFaults>;

function applyCustomerPatch(customers: CheckoutRecords["customers"], id: string, text: string): DodoAnswer {
  const existing = customers.get(id);
  if (existing === undefined) return refuse(404, "NOT_FOUND");
  const patch = z.object({ email: z.email(), name: z.string().optional() }).safeParse(JSON.parse(text));
  if (!patch.success) return refuse(422, "INVALID_REQUEST_BODY");
  const updated = {
    ...existing,
    email: patch.data.email,
    ...(patch.data.name !== undefined && { name: patch.data.name }),
  };
  customers.set(id, updated);
  return { status: 200, body: updated };
}

function readSessionAnswer(
  sessions: CheckoutRecords["sessions"],
  id: string,
  payments: readonly { payment_id: string; status: string; metadata: Record<string, string | number | boolean> }[],
): DodoAnswer {
  const session = sessions.get(id);
  if (session === undefined) return refuse(404, "NOT_FOUND");
  const payment = payments.find((item) => item.metadata["order_id"] === session.request.metadata["order_id"]);
  return {
    status: 200,
    body: {
      id,
      created_at: session.createdAt.toISOString(),
      expires_at: session.expiresAt.toISOString(),
      payment_id: payment?.payment_id ?? null,
      payment_status: payment?.status ?? null,
    },
  };
}

/** Dodo's customers and checkout sessions. `clock` moves its time, which ends idempotency keys. */
export function createDodoCheckout(checkoutOrigin: string, sells: (productId: string) => boolean) {
  const { shown, operations } = createRecords(checkoutOrigin, sells);
  const faults: CheckoutFaults = createFaults();
  const changes: { path: string; key: string | undefined }[] = [];
  const runOnce = createIdempotencyKeys(() => shown.clock.now.getTime());

  async function change(path: string, key: string | undefined, text: string): Promise<DodoAnswer | undefined> {
    const operation = operations.get(path);
    if (operation === undefined) return undefined;
    changes.push({ path, key });
    const run = () => faults.answerWith(path, () => operation(JSON.parse(text)));
    return runOnce(key, `POST ${path} ${text}`, run);
  }
  /** Source: https://docs.dodopayments.com/api-reference/customers/get-customers.md */
  function listCustomers(query: URLSearchParams): DodoAnswer {
    const matches = [...shown.customers.values()].filter((customer) => customer.email === query.get("email"));
    return { status: 200, body: { items: matches.slice(0, Number(query.get("page_size") ?? 10)) } };
  }
  const patchCustomer = (id: string, text: string) =>
    faults.answerWith(`/customers/${id}`, () => applyCustomerPatch(shown.customers, id, text));
  // Source: https://docs.dodopayments.com/api-reference/checkout-sessions/get-checkouts.md
  const readSession = (
    id: string,
    payments: readonly {
      payment_id: string;
      status: string;
      metadata: Record<string, string | number | boolean>;
    }[],
  ) => faults.answerWith(`/checkouts/${id}`, () => readSessionAnswer(shown.sessions, id, payments));
  return { ...shown, ...faults.shown, changes, change, listCustomers, patchCustomer, readSession };
}
