import {
  CONFIG_HISTORY_PATH,
  CONFIG_PUBLISH_PATH,
  CONFIG_REVIEW_PATH,
  CONFIG_ROLLBACK_PATH,
  LABELS_MEDIA_TYPE,
  originalUiLabels,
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

function originalLabelsOnly(key: string, value: unknown) {
  return key === "uiLabels" ? originalUiLabels(labels.parse(value)) : value;
}

/** Both Fastify and oRPC have serialized the response by this point. Never change stored settings. */
export const sendLabelProfile: onSendHookHandler = (request, reply, payload, done) => {
  if (reply.statusCode !== 200 && reply.statusCode !== 202) return done(null, payload);
  if (!labelPaths.has(request.url.split("?", 1)[0] ?? "")) return done(null, payload);
  const vary = reply.getHeader("vary");
  reply.header("vary", vary ? `${String(vary)}, Accept` : "Accept");
  if (request.headers.accept === LABELS_MEDIA_TYPE) {
    reply.type(LABELS_MEDIA_TYPE);
    return done(null, payload);
  }
  done(null, typeof payload === "string" ? JSON.stringify(JSON.parse(payload, originalLabelsOnly)) : payload);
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
