import { narrowBudget, safeFetch, type HttpBudget, type SafeFetchJsonOptions } from "@acme/http";
import { z } from "zod";

/** A provider step failed. The message names the step and the failure type, never a URL, token or value. */
export class ProviderFailure extends Error {
  readonly step: string;
  constructor(step: string, cause: string) {
    super(`${step} failed: ${cause}`);
    this.step = step;
  }
}

/** Infisical returns no update time for an imported secret, so `updatedAt` is absent for one. */
export type SecretMetadata = { readonly name: string; readonly updatedAt?: string };

type InfisicalOptions = {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  projectId: string;
  environment: string;
  secretPath: string;
  deadlineMs: number;
  /** Attempts for the idempotent listing calls. Sign-in and writes never retry. */
  maxAttempts: number;
  /** The process HTTP budget. The Infisical deadline and attempts narrow it. */
  http: HttpBudget;
};

const loginSchema = z.object({ accessToken: z.string().min(1) });
// The v4 response lists the environment's own secrets, then each import with its secrets. Imported entries have
// no createdAt or updatedAt.
const listingSchema = <T extends z.ZodRawShape>(own: T) =>
  z.object({
    secrets: z.array(z.object({ secretKey: z.string(), ...own })),
    imports: z
      .array(z.object({ secrets: z.array(z.object({ secretKey: z.string(), secretValue: z.string() })) }))
      .default([]),
  });
const metadataSchema = listingSchema({ updatedAt: z.string() });
const valuesSchema = listingSchema({ secretValue: z.string() });

type ImportedSecret = { secretKey: string; secretValue: string };

// A secret of the environment overrides an imported one with the same name.
function importedOnly(own: readonly { secretKey: string }[], imports: readonly { secrets: ImportedSecret[] }[]) {
  const ownNames = new Set(own.map(({ secretKey }) => secretKey));
  return imports.flatMap(({ secrets }) => secrets).filter(({ secretKey }) => !ownNames.has(secretKey));
}

async function call<T>(step: string, url: string, options: SafeFetchJsonOptions<T>): Promise<T> {
  const result = await safeFetch<T>(url, options);
  if (result.isErr()) throw new ProviderFailure(step, result.error._tag);
  return result.value;
}

function signIn(options: InfisicalOptions, deadlineMs: number) {
  return call("infisical-login", `${options.baseUrl}/v1/auth/universal-auth/login`, {
    method: "POST",
    json: { clientId: options.clientId, clientSecret: options.clientSecret },
    schema: loginSchema,
    deadlineMs,
    maxAttempts: 1,
  });
}

function pickValues({ secrets, imports }: z.infer<typeof valuesSchema>, names: readonly string[]) {
  const values = new Map<string, string>();
  for (const name of names) {
    const own = secrets.find(({ secretKey }) => secretKey === name);
    const sources = own ? [own] : importedOnly(secrets, imports).filter(({ secretKey }) => secretKey === name);
    // The v4 reference does not say which import wins, so two imports of one name stop the read.
    if (sources.length > 1) throw new ProviderFailure("infisical-read", "AmbiguousImport");
    if (sources[0]) values.set(name, sources[0].secretValue);
  }
  return values;
}

/** Reads one Infisical environment with a machine identity. Listing keeps names and update times only. */
export function createInfisicalSource(options: InfisicalOptions) {
  const budget = narrowBudget(options.http, options);
  let login: Promise<{ accessToken: string }> | undefined;
  const authorization = async () => {
    login ??= signIn(options, budget.deadlineMs);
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
    call(step, `${options.baseUrl}/v4/secrets?${query}`, { ...budget, headers: await authorization(), schema });

  return {
    async list(): Promise<SecretMetadata[]> {
      const { secrets, imports } = await list("infisical-list", metadataSchema);
      const imported = new Set(importedOnly(secrets, imports).map(({ secretKey }) => secretKey));
      return [
        ...secrets.map(({ secretKey, updatedAt }) => ({ name: secretKey, updatedAt })),
        ...[...imported].map((name) => ({ name })),
      ];
    },
    async values(names: readonly string[]): Promise<Map<string, string>> {
      return pickValues(await list("infisical-read", valuesSchema), names);
    },
  };
}

type RenderOptions = {
  baseUrl: string;
  apiKey: string;
  serviceId: string;
  deadlineMs: number;
  /** Attempts for the idempotent listing call. Writes never retry. */
  maxAttempts: number;
  /** The process HTTP budget. The Render deadline and attempts narrow it. */
  http: HttpBudget;
  pageSize: number;
};

const pageSchema = z.array(z.object({ envVar: z.object({ key: z.string() }), cursor: z.string() }));
const maxPages = 50;
// Render echoes the stored value. Only the key is kept.
const writtenSchema = z.object({ key: z.string() });

/** Lists and sets the variables of one Render service. Listing keeps names only. */
export function createRenderEnv(options: RenderOptions) {
  const base = `${options.baseUrl}/services/${encodeURIComponent(options.serviceId)}/env-vars`;
  const headers = { authorization: `Bearer ${options.apiKey}` };
  const budget = narrowBudget(options.http, options);
  return {
    async names(): Promise<string[]> {
      const names: string[] = [];
      let cursor = "";
      for (let page = 0; page < maxPages; page += 1) {
        const query = new URLSearchParams({ limit: String(options.pageSize), ...(cursor ? { cursor } : {}) });
        const entries = await call("render-list", `${base}?${query}`, { ...budget, headers, schema: pageSchema });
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
        deadlineMs: budget.deadlineMs,
        maxAttempts: 1,
      });
    },
  };
}
