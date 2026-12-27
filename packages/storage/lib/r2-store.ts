import { narrowBudget, safeFetch, type HttpBudget, type RawResponse } from "@acme/http";
import { NotFoundFailure, UpstreamFailure } from "@acme/errors";
import { z } from "zod";
import type { ObjectStore, SignedAccess } from "./access.ts";
import type { ObjectKey } from "./keys.ts";
import { presignObjectUrl, type ObjectBucketCredentials, type PresignInput } from "./r2-signing.ts";

export type ObjectBucketBinding = {
  readonly endpoint: string;
  readonly bucket: string;
  readonly credentials: ObjectBucketCredentials;
};

/** `deadlineMs` and `maxAttempts` are `parseProvidersEnv(env).r2`; they narrow the process `http` budget. */
export type R2ObjectStoreOptions = {
  binding: ObjectBucketBinding;
  deadlineMs: number;
  maxAttempts: number;
  http: HttpBudget;
  clock?: () => number;
};

// R2 accepts the S3 region "auto". Source: https://developers.cloudflare.com/r2/api/s3/api/
const region = "auto";
const operationLifetimeSeconds = 60;
const loopbackHosts = new Set(["127.0.0.1", "[::1]", "localhost"]);

export const objectBucketBindingSchema = z.object({
  endpoint: z
    .url()
    .refine((value) => {
      const url = new URL(value);
      return url.pathname === "/" && (url.protocol === "https:" || loopbackHosts.has(url.hostname));
    })
    .transform((value) => new URL(value).origin),
  bucket: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/u),
  credentials: z.object({ accessKeyId: z.string().min(1), secretAccessKey: z.string().min(1) }),
});

export function parseObjectBucketBindings(input: { tenant: unknown; settings: unknown }): {
  tenant: ObjectBucketBinding;
  settings: ObjectBucketBinding;
} {
  const result = z
    .object({ tenant: objectBucketBindingSchema, settings: objectBucketBindingSchema })
    .safeParse(input);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join("."));
    throw new Error(`Invalid object bucket bindings. Fields: ${fields.join(", ")}`);
  }
  const { tenant, settings } = result.data;
  if (tenant.bucket === settings.bucket || tenant.credentials.accessKeyId === settings.credentials.accessKeyId) {
    throw new Error("Tenant objects need their own bucket and credentials");
  }
  return result.data;
}

type StoreContext = { binding: ObjectBucketBinding; clock: () => number; budget: HttpBudget };

function sign(
  context: StoreContext,
  method: PresignInput["method"],
  key: string,
  expiresInSeconds: number,
): SignedAccess {
  const nowMs = context.clock();
  const url = presignObjectUrl({
    method,
    url: new URL(`/${context.binding.bucket}/${key}`, context.binding.endpoint),
    region,
    credentials: context.binding.credentials,
    nowMs,
    expiresInSeconds,
  });
  return { url, expiresAtMs: Math.floor(nowMs / 1_000) * 1_000 + expiresInSeconds * 1_000 };
}

// Round down so a signed URL never outlives the permitted lifetime.
function signFor(context: StoreContext, method: "GET" | "PUT", key: ObjectKey, expiresInMs: number) {
  const seconds = Math.floor(expiresInMs / 1_000);
  if (seconds < 1) return Promise.reject(new NotFoundFailure({ code: "NOT_FOUND" }));
  return Promise.resolve(sign(context, method, key, seconds));
}

async function call(
  context: StoreContext,
  method: PresignInput["method"],
  key: string,
  { body, headers }: { body?: Uint8Array; headers?: Readonly<Record<string, string>> } = {},
): Promise<RawResponse> {
  // Only GET retries: a PUT under If-None-Match or If-Match may have landed before it failed (see canRetryMethod).
  const result = await safeFetch(sign(context, method, key, operationLifetimeSeconds).url, {
    ...context.budget,
    method,
    raw: true,
    ...(body === undefined ? {} : { body: new Uint8Array(body) }),
    ...(headers === undefined ? {} : { headers }),
  });
  if (result.isErr()) throw result.error;
  return result.value;
}

const contextOf = (options: R2ObjectStoreOptions): StoreContext => ({
  binding: options.binding,
  clock: options.clock ?? Date.now,
  budget: narrowBudget(options.http, options),
});

const hasStatus = (error: unknown, statuses: readonly number[]) =>
  error instanceof UpstreamFailure && statuses.includes(error.status ?? 0);

export function createR2ObjectStore(options: R2ObjectStoreOptions): ObjectStore {
  const context = contextOf(options);
  return {
    signRead: (key, expiresInMs) => signFor(context, "GET", key, expiresInMs),
    signWrite: (key, expiresInMs) => signFor(context, "PUT", key, expiresInMs),
    async put(key, bytes) {
      await call(context, "PUT", key, { body: bytes });
    },
    async delete(key) {
      await call(context, "DELETE", key);
    },
    async head(key) {
      try {
        const response = await call(context, "HEAD", key);
        return { sizeBytes: Number(response.headers.get("content-length") ?? "0") };
      } catch (error) {
        if (hasStatus(error, [404])) return undefined;
        throw error;
      }
    },
  };
}

export type ConditionalWrite = { readonly ifNoneMatch: "*" } | { readonly ifMatch: string };
export type ConditionalObject = {
  get(): Promise<{ readonly body: string; readonly etag: string } | undefined>;
  put(body: string, condition: ConditionalWrite): Promise<"written" | "precondition_failed">;
};

// S3 conditional writes answer 412 on a mismatch, 404 for If-Match on a missing key and 409 for a
// concurrent conditional write. Source: https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html
const preconditionStatuses = [404, 409, 412] as const;

/** One text object written only under `If-None-Match: *` or `If-Match: <etag>`. */
export function createR2ConditionalObject(options: R2ObjectStoreOptions & { key: string }): ConditionalObject {
  const context = contextOf(options);
  return {
    async get() {
      try {
        const response = await call(context, "GET", options.key);
        return { body: new TextDecoder().decode(response.bytes), etag: response.headers.get("etag") ?? "" };
      } catch (error) {
        if (hasStatus(error, [404])) return undefined;
        throw error;
      }
    },
    async put(body, condition) {
      const headers = "ifNoneMatch" in condition ? { "if-none-match": "*" } : { "if-match": condition.ifMatch };
      try {
        await call(context, "PUT", options.key, { body: new TextEncoder().encode(body), headers });
        return "written";
      } catch (error) {
        if (hasStatus(error, preconditionStatuses)) return "precondition_failed";
        throw error;
      }
    },
  };
}
