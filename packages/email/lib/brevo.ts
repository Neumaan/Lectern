import { safeFetch, type HttpBudget } from "@acme/http";
import { z } from "zod";

export type BrevoSettings = HttpBudget & {
  apiBaseUrl: string;
  apiKey: string;
  sender: { name: string; email: string };
};

type Email = { to: string; sendKey: string; subject: string; textContent: string; htmlContent: string };

/** `unanswered` means Brevo may have accepted the message: the call timed out or the connection was lost. */
type SendResult = { outcome: "sent" | "unanswered" } | { outcome: "refused"; httpStatus: number };

const duplicateSchema = z.object({ code: z.literal("duplicate_parameter") });

function isDuplicate(bytes: Uint8Array) {
  try {
    return duplicateSchema.safeParse(JSON.parse(new TextDecoder().decode(bytes))).success;
  } catch (error) {
    if (error instanceof SyntaxError) return false;
    throw error;
  }
}

/**
 * Sends one email. Brevo takes one request per `idempotencyKey` within 30 minutes and answers a repeat with
 * `duplicate_parameter`, which means that it already has this message.
 * Sources: https://developers.brevo.com/reference/send-transac-email and
 * https://developers.brevo.com/docs/heterogenous-versions-batch-emails
 */
export async function sendEmail(settings: BrevoSettings, email: Email): Promise<SendResult> {
  const { apiBaseUrl, apiKey, sender, ...budget } = settings;
  const { to, sendKey, ...content } = email;
  const response = await safeFetch(`${apiBaseUrl}/smtp/email`, {
    ...budget,
    method: "POST",
    headers: { "api-key": apiKey },
    json: { sender, to: [{ email: to }], ...content, headers: { idempotencyKey: sendKey } },
    raw: true,
    observe: true,
  });
  if (response.isErr()) return { outcome: "unanswered" };
  const { status, bytes } = response.value;
  const accepted = status === 201 || status === 202 || (status === 400 && isDuplicate(bytes));
  return accepted ? { outcome: "sent" } : { outcome: "refused", httpStatus: status };
}
