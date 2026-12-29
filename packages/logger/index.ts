import { pino, type DestinationStream } from "pino";

/** Headers the API and the workspace server read or send that carry a credential, a session or a signature. */
const credentialHeaders = [
  "authorization",
  "cookie",
  "set-cookie",
  "svix-signature",
  "x-sentry-auth",
  "x-webhook-signature",
  "x-workspace-proxy-secret",
];

/** Settings, grants and provider replies that hold a credential, by the field names the code gives them. */
const credentialFields = [
  "token",
  "jwt",
  "secretKey",
  "jwtKey",
  "signingSecret",
  "readinessToken",
  "workspaceProxySecret",
  "accessKeyId",
  "secretAccessKey",
  "appUrl",
  "migrationUrl",
];

const headerPaths = ["req.headers", "res.headers", "headers"].flatMap((parent) =>
  credentialHeaders.map((name) => `${parent}["${name}"]`),
);
// A field is removed at the top of a log line and one object below it, as in `{ clerk: { secretKey } }`.
const fieldPaths = credentialFields.flatMap((name) => [name, `*.${name}`]);

export function createLogger(destination: DestinationStream = pino.destination(1)) {
  return pino({ redact: { paths: [...headerPaths, ...fieldPaths], remove: true } }, destination);
}
