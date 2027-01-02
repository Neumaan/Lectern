import {
  CONFIG_BILLING_ACCEPT,
  CONFIG_HISTORY_PATH,
  isBillingProfileField,
  isOnboardingProfileField,
  CONFIG_PUBLISH_PATH,
  CONFIG_REVIEW_PATH,
  CONFIG_ROLLBACK_PATH,
  LABELS_MEDIA_TYPE,
  MARKETING_MEDIA_TYPE,
  ONBOARDING_MEDIA_TYPE,
  originalUiLabels,
  type ProductSettings,
  isOriginalUiLabel,
} from "@acme/config";
import { ValidationFailure } from "@acme/errors";
import type { onSendHookHandler } from "fastify";
import { z } from "zod";

const labelPaths = new Set([
  "/rpc/workspace/content",
  CONFIG_HISTORY_PATH,
  CONFIG_REVIEW_PATH,
  CONFIG_PUBLISH_PATH,
  CONFIG_ROLLBACK_PATH,
]);

const labels = z.record(z.string(), z.string());

function stripMarketing(key: string, value: unknown) {
  return key === "marketing" || isBillingProfileField(key) || isOnboardingProfileField(key) ? undefined : value;
}

function originalLabelsOnly(key: string, value: unknown) {
  if (key === "marketing" || isBillingProfileField(key) || isOnboardingProfileField(key)) return undefined;
  return key === "uiLabels" ? originalUiLabels(labels.parse(value)) : value;
}

function filterProfile(payload: unknown, replacer: (key: string, value: unknown) => unknown) {
  return typeof payload === "string" ? JSON.stringify(JSON.parse(payload, replacer)) : payload;
}

/** Both Fastify and oRPC have serialized the response by this point. Never change stored settings. */
export const sendLabelProfile: onSendHookHandler = (request, reply, payload, done) => {
  if (reply.statusCode !== 200 && reply.statusCode !== 202) return done(null, payload);
  if (!labelPaths.has(request.url.split("?", 1)[0] ?? "")) return done(null, payload);
  const vary = reply.getHeader("vary");
  reply.header("vary", vary ? `${String(vary)}, Accept` : "Accept");
  const accept = request.headers.accept;
  if (accept === ONBOARDING_MEDIA_TYPE) {
    reply.type(ONBOARDING_MEDIA_TYPE);
    return done(null, payload);
  }
  if (accept === CONFIG_BILLING_ACCEPT) {
    reply.type(CONFIG_BILLING_ACCEPT);
    return done(
      null,
      filterProfile(payload, (key, value) => (isOnboardingProfileField(key) ? undefined : value)),
    );
  }
  if (accept === MARKETING_MEDIA_TYPE) {
    reply.type(MARKETING_MEDIA_TYPE);
    return done(
      null,
      filterProfile(payload, (key, value) =>
        isBillingProfileField(key) || isOnboardingProfileField(key) ? undefined : value,
      ),
    );
  }
  if (accept === LABELS_MEDIA_TYPE) {
    reply.type(LABELS_MEDIA_TYPE);
    return done(null, filterProfile(payload, stripMarketing));
  }
  done(null, filterProfile(payload, originalLabelsOnly));
};

/** Check the active version inside the publish transaction, before a legacy draft can erase a hidden label. */
export function requireVisibleLabels(current: object | undefined, extended: boolean) {
  if (!extended && Object.keys(current ?? {}).some((key) => !isOriginalUiLabel(key))) {
    throw new ValidationFailure({
      code: "VALIDATION_ERROR",
      fields: ["uiLabels"],
      issues: [{ path: "settings.uiLabels", message: "This editor cannot display all published labels." }],
    });
  }
}

/** A legacy editor cannot round-trip billing settings it never received. */
export function requireVisibleBilling(settings: ProductSettings | undefined, visible: boolean) {
  if (visible || settings === undefined) return;
  const overrides = [...Object.keys(settings.copy ?? {}), ...Object.keys(settings.navigation ?? {})];
  if (settings.billing === undefined && !overrides.some(isBillingProfileField)) return;
  throw new ValidationFailure({
    code: "VALIDATION_ERROR",
    fields: ["billing"],
    issues: [{ path: "settings.billing", message: "This editor cannot display all published billing settings." }],
  });
}
