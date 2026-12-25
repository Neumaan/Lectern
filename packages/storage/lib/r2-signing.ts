import { createHash, createHmac } from "node:crypto";

export type ObjectBucketCredentials = {
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
};

export type PresignInput = {
  method: "GET" | "HEAD" | "PUT" | "DELETE";
  url: URL;
  region: string;
  credentials: ObjectBucketCredentials;
  nowMs: number;
  expiresInSeconds: number;
};

// Source: https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html
const algorithm = "AWS4-HMAC-SHA256";

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/gu,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function hmac(key: string | Buffer, value: string): Buffer {
  return createHmac("sha256", key).update(value, "utf8").digest();
}

function amzTimestamp(nowMs: number): string {
  return new Date(Math.floor(nowMs / 1_000) * 1_000).toISOString().replace(/[-:]/gu, "").replace(".000", "");
}

export function presignObjectUrl(input: PresignInput): string {
  const timestamp = amzTimestamp(input.nowMs);
  const date = timestamp.slice(0, 8);
  const scope = `${date}/${input.region}/s3/aws4_request`;
  const query: [string, string][] = [
    ["X-Amz-Algorithm", algorithm],
    ["X-Amz-Credential", `${input.credentials.accessKeyId}/${scope}`],
    ["X-Amz-Date", timestamp],
    ["X-Amz-Expires", String(input.expiresInSeconds)],
    ["X-Amz-SignedHeaders", "host"],
  ];
  const canonicalQuery = query.map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`).join("&");
  const canonicalPath = input.url.pathname
    .split("/")
    .map((segment) => encodeRfc3986(decodeURIComponent(segment)))
    .join("/");
  const canonicalRequest = [
    input.method,
    canonicalPath,
    canonicalQuery,
    `host:${input.url.host}\n`,
    "host",
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const stringToSign = [
    algorithm,
    timestamp,
    scope,
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const signingKey = ["s3", "aws4_request"].reduce(
    (key, part) => hmac(key, part),
    hmac(hmac(`AWS4${input.credentials.secretAccessKey}`, date), input.region),
  );
  const signature = hmac(signingKey, stringToSign).toString("hex");
  return `${input.url.origin}${canonicalPath}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
