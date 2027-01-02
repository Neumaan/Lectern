import {
  APP_ROUTES,
  CHOOSE_ONBOARDING_PATH,
  REMEMBERED_CHOICES_PATH,
  defaultProductSettings,
  ignoreUnknownFields,
  marketingSettingsFor,
  publicContentPath,
  publicContentSchema,
  onboardingChoiceSchema,
  type PublicContent,
} from "@acme/config";
import { safeFetch } from "@acme/http";
import { z } from "zod";
import { destination, recoverOrder, type ChoiceGuard, type Choices } from "./remembered-choices-billing.ts";
import { clearWorkspaceSessionCookie } from "./sign-in-session.ts";
import { checkWorkspaceSession, currentTime } from "./workspace-session.ts";

const cookieName = "app_choices";
const choicesSchema = onboardingChoiceSchema;
type ChoiceKey = keyof Choices;
type Price = { usdCents: number; taxIncluded: boolean; monthlyCredits: number };
const storedSchema = choicesSchema.extend({
  createdAt: z.coerce.number().int().nonnegative(),
  usdCents: z.coerce.number().int().positive().optional(),
  monthlyCredits: z.coerce.number().int().positive().optional(),
  taxIncluded: z.enum(["true", "false"]).optional(),
  unavailable: z.string().optional(),
});
type Stored = z.infer<typeof storedSchema>;
const choiceKeys: readonly ChoiceKey[] = ["plan", "interval", "template", "example"];

function readCookie(request: Request): Stored | undefined {
  const raw = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  if (!raw || raw.length > 2048) return undefined;
  const result = storedSchema.safeParse(Object.fromEntries(new URLSearchParams(raw)));
  return result.success ? result.data : undefined;
}

function cookieHeader(value: string, maxAge: number, secure: boolean) {
  return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

type PlanOffer = NonNullable<PublicContent["onboardingChoices"]>["plans"][number];

function resolvePlanPrice(plan: PlanOffer | undefined, interval: Choices["interval"]): Price | undefined {
  const months = interval === "annual" ? 12 : interval === "monthly" ? 1 : 0;
  const price = plan?.prices.find((item) => item.intervalMonths === months);
  return plan && price
    ? { usdCents: price.usdCents, taxIncluded: price.taxIncluded, monthlyCredits: plan.monthlyCredits }
    : undefined;
}

function validChoices(input: Choices, content: PublicContent) {
  const plan = (content.onboardingChoices?.plans ?? []).find((item) => item.key === input.plan);
  const choices: Choices = {};
  const unavailable: ChoiceKey[] = [];
  if (input.plan) {
    if (plan) choices.plan = plan.key;
    else unavailable.push("plan");
  }
  if (input.interval && plan) {
    if (resolvePlanPrice(plan, input.interval)) choices.interval = input.interval;
    else unavailable.push("interval");
  }
  if (input.template) unavailable.push("template");
  if (input.example) unavailable.push("example");
  return { choices, unavailable, currentPrice: resolvePlanPrice(plan, choices.interval) };
}

function originalPrice(stored: Stored): Price | undefined {
  if (!stored.usdCents || !stored.monthlyCredits || stored.taxIncluded === undefined) return undefined;
  return {
    usdCents: stored.usdCents,
    monthlyCredits: stored.monthlyCredits,
    taxIncluded: stored.taxIncluded === "true",
  };
}

function selectedPrice(
  choices: Choices,
  price: Price | undefined,
  createdAt: number,
  unavailable: readonly string[],
) {
  const entries: Record<string, string> = { createdAt: String(createdAt), unavailable: unavailable.join(",") };
  for (const choice of choiceKeys) if (choices[choice]) entries[choice] = choices[choice];
  if (price)
    Object.assign(entries, {
      usdCents: String(price.usdCents),
      monthlyCredits: String(price.monthlyCredits),
      taxIncluded: String(price.taxIncluded),
    });
  return new URLSearchParams(entries).toString();
}

type SelectionContext = {
  guard: ChoiceGuard;
  request: Request;
  headers: Headers;
  content: PublicContent;
  previous: Stored | undefined;
  ttl: number;
  signedIn: boolean;
};

function collectSelectionInput(
  url: URL,
  previous: Stored | undefined,
  recoveredChoices: Choices | undefined,
): Record<string, string> {
  const input: Record<string, string> = {};
  for (const name of choiceKeys) {
    const candidate = recoveredChoices ? recoveredChoices[name] : (url.searchParams.get(name) ?? previous?.[name]);
    const parsed = choicesSchema.shape[name].safeParse(candidate);
    if (parsed.success && parsed.data) input[name] = parsed.data;
  }
  return input;
}

async function rememberSelection(context: SelectionContext) {
  const { guard, request, headers, content, previous, ttl, signedIn } = context;
  const url = new URL(request.url);
  const recoveryOrder = url.searchParams.get("recoveryOrder");
  const recovery = recoveryOrder === null ? undefined : await recoverOrder(guard, request, recoveryOrder);
  if (recovery instanceof Response) return recovery;
  const input = collectSelectionInput(url, previous, recovery?.choices);
  const selected = validChoices(input, content);
  const price = recovery?.price ?? selected.currentPrice;
  const value = selectedPrice(selected.choices, price, currentTime(guard).getTime(), selected.unavailable);
  headers.append("set-cookie", cookieHeader(value, Math.floor(ttl / 1000), url.protocol === "https:"));
  const location = signedIn ? await destination(guard, request, selected.choices) : APP_ROUTES.signUp;
  return new Response(null, { status: 302, headers: { location } });
}

async function guardChoiceSession(guard: ChoiceGuard, request: Request, headers: Headers, choosing: boolean) {
  const secure = new URL(request.url).protocol === "https:";
  const session = await checkWorkspaceSession(guard, request.headers.get("cookie"), secure, headers);
  if (session === "rejected") headers.append("set-cookie", clearWorkspaceSessionCookie(secure));
  if (!choosing && session !== "active") {
    return new Response(null, { status: session === "unavailable" ? 503 : 401 });
  }
  return { secure, signedIn: session === "active" };
}

async function loadPublishedContent(guard: ChoiceGuard): Promise<PublicContent | Response> {
  const published = await safeFetch(`${guard.apiOrigin}${publicContentPath}`, {
    schema: ignoreUnknownFields(publicContentSchema),
    deadlineMs: guard.limits.checkDeadlineMs,
    maxAttempts: 1,
  });
  if (published.isErr()) {
    guard.logger.warn(`Remembered choices unavailable (${published.error.code}).`);
    return new Response(null, { status: 503 });
  }
  return published.value;
}

function readStoredChoiceState(request: Request, content: PublicContent, now: number) {
  const ttl =
    content.marketing?.rememberedChoicesTtlMs ??
    marketingSettingsFor(defaultProductSettings).rememberedChoicesTtlMs;
  const stored = readCookie(request);
  const expired = stored !== undefined && (stored.createdAt > now || now - stored.createdAt >= ttl);
  return { ttl, expired, previous: expired ? undefined : stored };
}

function choicesResponse(state: {
  previous: Stored | undefined;
  expired: boolean;
  content: PublicContent;
  secure: boolean;
  headers: Headers;
}) {
  const { previous, expired, content, secure, headers } = state;
  if (!previous) {
    if (expired) headers.append("set-cookie", cookieHeader("", 0, secure));
    return Response.json({ choices: {}, unavailable: [], expired });
  }
  const selected = validChoices(previous, content);
  const storedUnavailable = previous.unavailable ? previous.unavailable.split(",") : [];
  const unavailable = [
    ...new Set([...selected.unavailable, ...choiceKeys.filter((name) => storedUnavailable.includes(name))]),
  ];
  return Response.json({
    ...selected,
    unavailable,
    expired: false,
    originalPrice: selected.choices.plan ? originalPrice(previous) : undefined,
  });
}

/** Workspace-only preferences: every read checks publication again; they never grant paid access. */
export async function rememberedChoicesRequest(
  guard: ChoiceGuard,
  request: Request,
  headers: Headers,
): Promise<Response | undefined> {
  const url = new URL(request.url);
  const choosing = url.pathname === CHOOSE_ONBOARDING_PATH;
  if (!choosing && url.pathname !== REMEMBERED_CHOICES_PATH) return undefined;
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { allow: "GET" } });
  const auth = await guardChoiceSession(guard, request, headers, choosing);
  if (auth instanceof Response) return auth;
  const content = await loadPublishedContent(guard);
  if (content instanceof Response) return content;
  const { ttl, expired, previous } = readStoredChoiceState(request, content, currentTime(guard).getTime());
  if (choosing) {
    return rememberSelection({ guard, request, headers, content, previous, ttl, signedIn: auth.signedIn });
  }
  return choicesResponse({ previous, expired, content, secure: auth.secure, headers });
}
