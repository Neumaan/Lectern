import { billingContract } from "@acme/api-contract";
import { workspaceCookieAuthorization } from "@acme/auth";
import { APP_ROUTES, type onboardingChoiceSchema, type ConsumerLimits } from "@acme/config";
import { safeFetch } from "@acme/http";
import { z } from "zod";

export type ChoiceGuard = {
  apiOrigin: string;
  limits: ConsumerLimits["workspaceAccess"];
  logger: { warn(message: string): void };
  now?: () => Date;
};

export type Choices = z.infer<typeof onboardingChoiceSchema>;

const overviewResponseSchema = z.object({
  json: z.object({
    subscription: z
      .object({ state: z.enum(["active", "ending", "grace", "ended"]), paidAccess: z.boolean() })
      .optional(),
  }),
});
const orderStatusResponseSchema = z.object({
  json: z.object({
    orderId: z.uuid(),
    status: z.enum(["pending", "confirmed", "failed"]),
    kind: z.literal("plan"),
    planKey: z.string(),
    intervalMonths: z.union([z.literal(1), z.literal(12)]),
    recordedTerms: z.object({
      usdCents: z.int().positive(),
      taxIncluded: z.boolean(),
      monthlyCredits: z.int().positive(),
    }),
  }),
});

type BillingPostOptions<S extends z.ZodType> = {
  guard: ChoiceGuard;
  path: string;
  authorization: string;
  payload: Record<string, unknown>;
  schema: S;
};

function callBillingPost<S extends z.ZodType>({
  guard,
  path,
  authorization,
  payload,
  schema,
}: BillingPostOptions<S>) {
  return safeFetch(`${guard.apiOrigin}${path}`, {
    method: "POST",
    headers: { authorization },
    json: { json: payload },
    deadlineMs: guard.limits.checkDeadlineMs,
    maxAttempts: 1,
    schema,
  });
}

const overviewPath = billingContract.overview["~orpc"].route.path ?? "/rpc/billing/overview";
const orderStatusPath = billingContract.orderStatus["~orpc"].route.path ?? "/rpc/billing/orders/status";

function routeForSubscription(choices: Choices, sub: { state: string; paidAccess: boolean } | undefined): string {
  if (choices.plan && sub && sub.state !== "ended") return APP_ROUTES.billing;
  return Boolean(choices.template ?? choices.example) && sub?.paidAccess
    ? APP_ROUTES.create
    : APP_ROUTES.workspace;
}

export async function destination(guard: ChoiceGuard, request: Request, choices: Choices) {
  if (!choices.plan && !choices.template && !choices.example) return APP_ROUTES.workspace;
  const authorization = workspaceCookieAuthorization(request.headers.get("cookie") ?? undefined);
  if (!authorization) return APP_ROUTES.workspace;
  const result = await callBillingPost({
    guard,
    path: overviewPath,
    authorization,
    payload: {},
    schema: overviewResponseSchema,
  });
  if (result.isErr()) {
    guard.logger.warn(`Remembered choice billing access unavailable (${result.error.code}).`);
    return APP_ROUTES.workspace;
  }
  return routeForSubscription(choices, result.value.json.subscription);
}

export async function recoverOrder(guard: ChoiceGuard, request: Request, order: string) {
  const parsed = z.uuid().safeParse(order);
  const authorization = workspaceCookieAuthorization(request.headers.get("cookie") ?? undefined);
  if (!authorization) return new Response(null, { status: 401 });
  if (!parsed.success) return new Response(null, { status: 400 });
  const result = await callBillingPost({
    guard,
    path: orderStatusPath,
    authorization,
    payload: { orderId: parsed.data },
    schema: orderStatusResponseSchema,
  });
  if (result.isErr()) {
    guard.logger.warn(`Failed payment choices unavailable (${result.error.code}).`);
    return new Response(null, { status: 503 });
  }
  const recovered = result.value.json;
  if (recovered.orderId !== parsed.data || recovered.status !== "failed")
    return new Response(null, { status: 409 });
  return {
    choices: {
      plan: recovered.planKey,
      interval: recovered.intervalMonths === 12 ? "annual" : "monthly",
    } satisfies Choices,
    price: recovered.recordedTerms,
  };
}
