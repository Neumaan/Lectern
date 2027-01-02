import { defaultLimits, defaultProviders, limitsFor } from "@acme/config";
import { onTestFinished } from "vitest";
import { z } from "zod";
import { createLocalHttpServerHarness, readRequestBody } from "../../../tests/fakes/local-http-server.ts";
import type { DodoSettings } from "../index.ts";

type ChangePlanMode =
  | {
      kind: "succeed";
      paymentId: string;
      totalCents: number;
      taxCents: number;
      renewalDate?: string;
      chargedAt?: Date;
    }
  | { kind: "action_required"; paymentId: string; paymentLink: string }
  | { kind: "fail_http"; status: number }
  | { kind: "fail_status" };

type FakeScheduledChange = {
  productId: string;
  prorationBillingMode: string;
  effectiveAt: string;
  idempotencyKey: string | undefined;
};

type PreviewState = { total_amount: number; tax: number; currency: string; next_billing_date?: string };

type SubscriptionState = {
  subscription_id: string;
  product_id: string;
  status: string;
  cancel_at_next_billing_date: boolean;
  previous_billing_date: string;
  next_billing_date: string;
  created_at: string;
  metadata: Record<string, never>;
};

type FakeDodoServerOptions = {
  initialSub?: {
    subscriptionId: string;
    productId: string;
    previousBillingDate: Date;
    nextBillingDate: Date;
    createdAt?: Date;
  };
  defaultPreview?: PreviewState;
  defaultChangeMode?: ChangePlanMode;
  strictScheduledDelete?: boolean;
};

const scheduleBodySchema = z.object({
  product_id: z.string(),
  quantity: z.number(),
  proration_billing_mode: z.string(),
  effective_at: z.string(),
});

const productIdBodySchema = z.object({ product_id: z.string() });

type FakeDodoState = {
  subscription: SubscriptionState | undefined;
  preview: PreviewState;
  changeMode: ChangePlanMode;
  payments: Map<string, Record<string, unknown>>;
  scheduled: Map<string, FakeScheduledChange>;
  strictScheduledDelete: boolean;
};

type JsonReply = { status: number; payload?: unknown };

function buildInitialSub(initial: FakeDodoServerOptions["initialSub"]): SubscriptionState | undefined {
  if (!initial) return undefined;
  const previous = initial.previousBillingDate.toISOString();
  return {
    subscription_id: initial.subscriptionId,
    product_id: initial.productId,
    status: "active",
    cancel_at_next_billing_date: false,
    previous_billing_date: previous,
    next_billing_date: initial.nextBillingDate.toISOString(),
    created_at: (initial.createdAt ?? initial.previousBillingDate).toISOString(),
    metadata: {},
  };
}

function createInitialState(options: FakeDodoServerOptions): FakeDodoState {
  const renewalDate = options.initialSub?.nextBillingDate.toISOString();
  const extraRenewal = renewalDate !== undefined ? { next_billing_date: renewalDate } : {};
  const extraModeDate = renewalDate !== undefined ? { renewalDate } : {};
  return {
    subscription: buildInitialSub(options.initialSub),
    preview: options.defaultPreview ?? { total_amount: 3190, tax: 290, currency: "USD", ...extraRenewal },
    changeMode: options.defaultChangeMode ?? {
      kind: "succeed",
      paymentId: `pay_upg_${options.initialSub?.subscriptionId ?? "default"}`,
      totalCents: 3190,
      taxCents: 290,
      ...extraModeDate,
    },
    payments: new Map(),
    scheduled: new Map(),
    strictScheduledDelete: options.strictScheduledDelete === true,
  };
}

function handlePreview(state: FakeDodoState): JsonReply {
  const { preview } = state;
  return {
    status: 200,
    payload: {
      immediate_charge: {
        summary: { total_amount: preview.total_amount, tax: preview.tax, currency: preview.currency },
      },
      ...(preview.next_billing_date !== undefined
        ? { new_plan: { next_billing_date: preview.next_billing_date } }
        : {}),
    },
  };
}

function handleImmediateSuccess(state: FakeDodoState, subId: string, parsedJson: unknown): JsonReply {
  const mode = state.changeMode;
  if (mode.kind !== "succeed") return { status: 500, payload: { code: "INVALID_MODE" } };
  const parsedBody = productIdBodySchema.parse(parsedJson);
  const chargedAt = mode.chargedAt ?? new Date(state.subscription?.previous_billing_date ?? Date.now());
  if (state.subscription !== undefined) {
    state.subscription = {
      ...state.subscription,
      product_id: parsedBody.product_id,
      ...(mode.renewalDate !== undefined
        ? { previous_billing_date: chargedAt.toISOString(), next_billing_date: mode.renewalDate }
        : {}),
    };
  }
  state.payments.set(mode.paymentId, {
    payment_id: mode.paymentId,
    subscription_id: subId,
    product_cart: [{ product_id: parsedBody.product_id }],
    total_amount: mode.totalCents,
    tax: mode.taxCents,
    currency: "USD",
    status: "succeeded",
    created_at: chargedAt.toISOString(),
    metadata: {},
    refunds: [],
    disputes: [],
  });
  return { status: 200, payload: { subscription_id: subId, payment_id: mode.paymentId, status: "active" } };
}

function handleChangePlan(
  state: FakeDodoState,
  req: { subId: string; body: string; idempotencyKey: string | undefined },
): JsonReply {
  const parsedJson: unknown = JSON.parse(req.body);
  const maybeScheduled = scheduleBodySchema.safeParse(parsedJson);
  if (maybeScheduled.success) {
    state.scheduled.set(req.subId, {
      productId: maybeScheduled.data.product_id,
      prorationBillingMode: maybeScheduled.data.proration_billing_mode,
      effectiveAt: maybeScheduled.data.effective_at,
      idempotencyKey: req.idempotencyKey,
    });
    return { status: 200, payload: { subscription_id: req.subId, status: "active" } };
  }
  const mode = state.changeMode;
  if (mode.kind === "fail_http") {
    return { status: mode.status, payload: { code: "PAYMENT_FAILED", message: "Card declined" } };
  }
  if (mode.kind === "fail_status")
    return { status: 200, payload: { subscription_id: req.subId, status: "failed" } };
  if (mode.kind === "action_required") {
    return {
      status: 200,
      payload: {
        subscription_id: req.subId,
        payment_id: mode.paymentId,
        payment_link: mode.paymentLink,
        status: "requires_customer_action",
      },
    };
  }
  return handleImmediateSuccess(state, req.subId, parsedJson);
}

function handleDeleteScheduled(state: FakeDodoState, subId: string): JsonReply {
  if (state.strictScheduledDelete && !state.scheduled.has(subId)) {
    return { status: 404, payload: { code: "NOT_FOUND", message: "No scheduled change" } };
  }
  state.scheduled.delete(subId);
  return { status: 204 };
}

type RouteReq = { method: string; pathname: string; body: string; idempotencyKey: string | undefined };
type RouteHandler = (state: FakeDodoState, id: string, req: RouteReq) => JsonReply;
const notFoundReply: JsonReply = { status: 404, payload: { code: "NOT_FOUND", message: "Not found" } };

const routeTable: readonly [string, RegExp, RouteHandler][] = [
  ["POST", /^\/subscriptions\/([\w-]+)\/change-plan\/preview$/u, (s) => handlePreview(s)],
  [
    "POST",
    /^\/subscriptions\/([\w-]+)\/change-plan$/u,
    (s, subId, req) => handleChangePlan(s, { subId, body: req.body, idempotencyKey: req.idempotencyKey }),
  ],
  ["DELETE", /^\/subscriptions\/([\w-]+)\/change-plan\/scheduled$/u, (s, id) => handleDeleteScheduled(s, id)],
  [
    "GET",
    /^\/subscriptions\/([\w-]+)$/u,
    (s, id) => (s.subscription?.subscription_id === id ? { status: 200, payload: s.subscription } : notFoundReply),
  ],
  [
    "GET",
    /^\/payments\/([\w-]+)$/u,
    (s, id) => {
      const payment = s.payments.get(id);
      return payment !== undefined ? { status: 200, payload: payment } : notFoundReply;
    },
  ],
];

function routeRequest(state: FakeDodoState, req: RouteReq): JsonReply {
  for (const [method, pattern, handle] of routeTable) {
    if (req.method !== method) continue;
    const id = pattern.exec(req.pathname)?.[1];
    if (id !== undefined) return handle(state, id, req);
  }
  return notFoundReply;
}

/** Starts a shared local fake Dodo HTTP server covering upgrade previews, immediate/scheduled plan changes, and lookups. */
export async function startPlanChangeDodo(options: FakeDodoServerOptions = {}) {
  const server = createLocalHttpServerHarness();
  const state = createInitialState(options);
  const requests: { method: string; path: string; body: string; idempotencyKey: string | undefined }[] = [];
  const apiBaseUrl = await server.start((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", "http://dodo.test");
      const body = await readRequestBody(req);
      const header = req.headers["idempotency-key"];
      const idempotencyKey = typeof header === "string" ? header : undefined;
      const method = req.method ?? "GET";
      requests.push({ method, path: url.pathname, body, idempotencyKey });
      const reply = routeRequest(state, { method, pathname: url.pathname, body, idempotencyKey });
      if (reply.status === 204) {
        res.writeHead(204).end();
        return;
      }
      res.writeHead(reply.status, { "content-type": "application/json" }).end(JSON.stringify(reply.payload));
    })();
  });
  onTestFinished(() => server.close());
  const dodo: DodoSettings = {
    ...limitsFor("http", defaultLimits),
    ...defaultProviders.dodo,
    apiBaseUrl,
    apiKey: "offline-dodo",
  };
  return {
    dodo,
    requests,
    scheduled: state.scheduled,
    setPreview: (next: PreviewState) => {
      state.preview = next;
    },
    setChangeMode: (next: ChangePlanMode) => {
      state.changeMode = next;
    },
  };
}
