import { safeFetch, type RawResponse } from "@acme/http";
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

export type R2ObjectStoreOptions = {
  binding: ObjectBucketBinding;
  clock?: () => number;
  deadlineMs?: number;
};

// R2 accepts the S3 region "auto". Source: https://developers.cloudflare.com/r2/api/s3/api/
const region = "auto";
const operationLifetimeSeconds = 60;
const loopbackHosts = new Set(["127.0.0.1", "[::1]", "localhost"]);

const bindingSchema = z.object({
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
  const result = z.object({ tenant: bindingSchema, settings: bindingSchema }).safeParse(input);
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

type StoreContext = { binding: ObjectBucketBinding; clock: () => number; deadlineMs: number };

function sign(
  context: StoreContext,
  method: PresignInput["method"],
  key: ObjectKey,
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
  key: ObjectKey,
  body?: Uint8Array,
): Promise<RawResponse> {
  const result = await safeFetch(sign(context, method, key, operationLifetimeSeconds).url, {
    method,
    raw: true,
    deadlineMs: context.deadlineMs,
    maxAttempts: 1,
    ...(body === undefined ? {} : { body: new Uint8Array(body) }),
  });
  if (result.isErr()) throw result.error;
  return result.value;
}

export function createR2ObjectStore(options: R2ObjectStoreOptions): ObjectStore {
  const context = {
    binding: options.binding,
    clock: options.clock ?? Date.now,
    deadlineMs: options.deadlineMs ?? 5_000,
  };
  return {
    signRead: (key, expiresInMs) => signFor(context, "GET", key, expiresInMs),
    signWrite: (key, expiresInMs) => signFor(context, "PUT", key, expiresInMs),
    async put(key, bytes) {
      await call(context, "PUT", key, bytes);
    },
    async delete(key) {
      await call(context, "DELETE", key);
    },
    async head(key) {
      try {
        const response = await call(context, "HEAD", key);
        return { sizeBytes: Number(response.headers.get("content-length") ?? "0") };
      } catch (error) {
        if (error instanceof UpstreamFailure && error.status === 404) return undefined;
        throw error;
      }
    },
  };
}
