import { ONBOARDING_MEDIA_TYPE } from "@acme/config";
import { privateRpcPrefix } from "./private-rpc-paths.ts";

const OVERVIEW_PATH = `${privateRpcPrefix}/billing/overview`;
const ORDER_STATUS_PATH = `${privateRpcPrefix}/billing/orderStatus`;
const CHECKOUT_PLAN_PATH = `${privateRpcPrefix}/billing/checkout/plan`;
const CHECKOUT_PACK_PATH = `${privateRpcPrefix}/billing/checkout/pack`;

export const billingOnboardingPaths: ReadonlySet<string> = new Set([
  OVERVIEW_PATH,
  ORDER_STATUS_PATH,
  CHECKOUT_PLAN_PATH,
  CHECKOUT_PACK_PATH,
]);

const ORDER_STATUS_ONBOARDING_FIELDS = new Set([
  "checkoutUrl",
  "failureReason",
  "initialSubscription",
  "priceChanged",
  "recordedTerms",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function omitSchemaKeys(schema: unknown, keys: ReadonlySet<string>): boolean {
  if (!isRecord(schema) || !isRecord(schema["properties"])) return false;
  const props = schema["properties"];
  const removed = Object.keys(props).filter((key) => keys.has(key));
  if (removed.length === 0) return false;
  schema["properties"] = Object.fromEntries(Object.entries(props).filter(([key]) => !keys.has(key)));
  if (Array.isArray(schema["required"])) {
    schema["required"] = schema["required"].filter((key) => typeof key === "string" && !keys.has(key));
  }
  return true;
}

function omitEnumValue(value: unknown, target: string): boolean {
  if (Array.isArray(value)) return value.map((item) => omitEnumValue(item, target)).includes(true);
  if (!isRecord(value)) return false;
  let changed = false;
  if (Array.isArray(value["enum"]) && value["enum"].includes(target)) {
    value["enum"] = value["enum"].filter((item) => item !== target);
    changed = true;
  }
  for (const child of Object.values(value)) {
    if (omitEnumValue(child, target)) changed = true;
  }
  return changed;
}

function legacyMutate(path: string, jsonSchema: unknown): boolean {
  const props = isRecord(jsonSchema) ? jsonSchema["properties"] : undefined;
  const inner = isRecord(props) ? props["json"] : undefined;
  if (path === OVERVIEW_PATH) return omitSchemaKeys(inner, new Set(["pendingPayment"]));
  if (path === ORDER_STATUS_PATH) return omitSchemaKeys(inner, ORDER_STATUS_ONBOARDING_FIELDS);
  if (path === CHECKOUT_PLAN_PATH || path === CHECKOUT_PACK_PATH) return omitEnumValue(inner, "pending_purchase");
  return false;
}

/** Keeps private billing onboarding additions on `profile=onboarding` so legacy schemas pass `oasdiff`. */
export function addPrivateBillingProfile(path: string, response: unknown): void {
  if (!billingOnboardingPaths.has(path) || !isRecord(response)) return;
  const content = response["content"];
  if (!isRecord(content) || !isRecord(content["application/json"])) return;
  const onboarding = structuredClone(content["application/json"]);
  if (legacyMutate(path, content["application/json"]["schema"])) {
    content[ONBOARDING_MEDIA_TYPE] = onboarding;
  }
}
