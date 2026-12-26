import { safeFetch, type SafeFetchJsonOptions } from "@acme/http";
import { z } from "zod";

/** A provider step failed. The message names the step and the failure type, never a URL, token or value. */
export class ProviderFailure extends Error {
  readonly step: string;
  constructor(step: string, cause: string) {
    super(`${step} failed: ${cause}`);
    this.step = step;
  }
}

export type SecretMetadata = { readonly name: string; readonly updatedAt: string };

type InfisicalOptions = {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  projectId: string;
  environment: string;
  secretPath: string;
  deadlineMs: number;
};

const loginSchema = z.object({ accessToken: z.string().min(1) });
const metadataSchema = z.object({ secrets: z.array(z.object({ secretKey: z.string(), updatedAt: z.string() })) });
const valuesSchema = z.object({ secrets: z.array(z.object({ secretKey: z.string(), secretValue: z.string() })) });

async function call<T>(step: string, url: string, options: SafeFetchJsonOptions<T>): Promise<T> {
  const result = await safeFetch<T>(url, options);
  if (result.isErr()) throw new ProviderFailure(step, result.error._tag);
  return result.value;
}

function signIn(options: InfisicalOptions) {
  return call("infisical-login", `${options.baseUrl}/v1/auth/universal-auth/login`, {
    method: "POST",
    json: { clientId: options.clientId, clientSecret: options.clientSecret },
    schema: loginSchema,
    deadlineMs: options.deadlineMs,
    maxAttempts: 1,
  });
}

/** Reads one Infisical environment with a machine identity. Listing keeps names and update times only. */
export function createInfisicalSource(options: InfisicalOptions) {
  let login: Promise<{ accessToken: string }> | undefined;
  const authorization = async () => {
    login ??= signIn(options);
    const { accessToken } = await login;
    return { authorization: `Bearer ${accessToken}` };
  };
  // GET /api/v4/secrets. The v3 raw route is deprecated.
  const query = new URLSearchParams({
    projectId: options.projectId,
    environment: options.environment,
    secretPath: options.secretPath,
  });
  const list = async <T>(step: string, schema: z.ZodType<T>) =>
    call(step, `${options.baseUrl}/v4/secrets?${query}`, {
      headers: await authorization(),
      schema,
      deadlineMs: options.deadlineMs,
    });

  return {
    async list(): Promise<SecretMetadata[]> {
      const { secrets } = await list("infisical-list", metadataSchema);
      return secrets.map(({ secretKey, updatedAt }) => ({ name: secretKey, updatedAt }));
    },
    async values(names: readonly string[]): Promise<Map<string, string>> {
      const wanted = new Set(names);
      const { secrets } = await list("infisical-read", valuesSchema);
      return new Map(
        secrets
          .filter(({ secretKey }) => wanted.has(secretKey))
          .map(({ secretKey, secretValue }) => [secretKey, secretValue]),
      );
    },
  };
}

type RenderOptions = { baseUrl: string; apiKey: string; serviceId: string; deadlineMs: number; pageSize: number };

const pageSchema = z.array(z.object({ envVar: z.object({ key: z.string() }), cursor: z.string() }));
const maxPages = 50;
// Render echoes the stored value. Only the key is kept.
const writtenSchema = z.object({ key: z.string() });

/** Lists and sets the variables of one Render service. Listing keeps names only. */
export function createRenderEnv(options: RenderOptions) {
  const base = `${options.baseUrl}/services/${encodeURIComponent(options.serviceId)}/env-vars`;
  const headers = { authorization: `Bearer ${options.apiKey}` };
  return {
    async names(): Promise<string[]> {
      const names: string[] = [];
      let cursor = "";
      for (let page = 0; page < maxPages; page += 1) {
        const query = new URLSearchParams({ limit: String(options.pageSize), ...(cursor ? { cursor } : {}) });
        const entries = await call("render-list", `${base}?${query}`, {
          headers,
          schema: pageSchema,
          deadlineMs: options.deadlineMs,
        });
        names.push(...entries.map(({ envVar }) => envVar.key));
        const next = entries.at(-1)?.cursor;
        if (entries.length < options.pageSize || next === undefined || next === cursor) return names;
        cursor = next;
      }
      throw new ProviderFailure("render-list", "PageLimit");
    },
    async write(name: string, value: string): Promise<void> {
      await call("render-write", `${base}/${encodeURIComponent(name)}`, {
        method: "PUT",
        headers,
        json: { value },
        schema: writtenSchema,
        deadlineMs: options.deadlineMs,
        maxAttempts: 1,
      });
    },
  };
}
