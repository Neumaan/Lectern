import { defaultLimits, defaultProviders, limitsFor } from "@acme/config";
import { z } from "zod";
import { createLocalHttpServerHarness, readRequestBody } from "./local-http-server.ts";

/** The send contract at https://developers.brevo.com/reference/send-transac-email, with the fields Lectern uses. */
const emailSchema = z.strictObject({
  sender: z.strictObject({ name: z.string().max(70), email: z.email() }),
  to: z.array(z.strictObject({ email: z.email() })).length(1),
  subject: z.string().min(1),
  textContent: z.string().min(1),
  htmlContent: z.string().min(1),
  headers: z.strictObject({ idempotencyKey: z.uuid() }),
});

type SentEmail = z.infer<typeof emailSchema>;
/** `timed-out` takes the message and never answers, the case where the caller cannot know that it was sent. */
type BrevoMode = "accepted" | "refused" | "timed-out";

/** `take` puts one email in the outbox and returns Brevo's answer, or `undefined` for no answer. */
function createBrevoMailbox() {
  const mailbox: { mode: BrevoMode; attempts: number } = { mode: "accepted", attempts: 0 };
  const outbox: SentEmail[] = [];
  const seenKeys = new Set<string>();
  function take(body: string) {
    mailbox.attempts += 1;
    const email = emailSchema.safeParse(JSON.parse(body));
    if (!email.success) return { status: 400, body: { code: "invalid_parameter", message: email.error.message } };
    const { to, headers } = email.data;
    if (seenKeys.has(headers.idempotencyKey)) {
      return { status: 400, body: { code: "duplicate_parameter", message: "Idempotency key was used before" } };
    }
    seenKeys.add(headers.idempotencyKey);
    if (mailbox.mode === "refused") {
      return { status: 400, body: { code: "invalid_parameter", message: `Cannot send to ${to[0]?.email}` } };
    }
    outbox.push(email.data);
    if (mailbox.mode === "timed-out") return undefined;
    return { status: 201, body: { messageId: `<${outbox.length}@brevo.test>` } };
  }
  return { mailbox, outbox, take };
}

export async function startBrevo() {
  const { mailbox, outbox, take } = createBrevoMailbox();
  const apiKey = "offline-brevo";
  const server = createLocalHttpServerHarness();
  const origin = await server.start((req, res) => {
    void readRequestBody(req).then((body) => {
      if (req.headers["api-key"] !== apiKey) return res.writeHead(401).end();
      if (req.method !== "POST" || req.url !== "/v3/smtp/email") return res.writeHead(404).end();
      const answer = take(body);
      if (!answer) return undefined;
      return res.writeHead(answer.status, { "content-type": "application/json" }).end(JSON.stringify(answer.body));
    });
  });
  const options = {
    ...limitsFor("http", defaultLimits),
    ...defaultProviders.brevo,
    apiBaseUrl: `${origin}/v3`,
    apiKey,
    sender: { name: "Lectern", email: "billing@lectern.test" },
  };
  return { options, mailbox, outbox, close: () => server.close() };
}
