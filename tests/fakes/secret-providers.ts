/// <reference types="node" />
import type { IncomingMessage } from "node:http";
import { z } from "zod";
import { createLocalHttpServerHarness, readRequestBody } from "./local-http-server.ts";

export type FakeSecret = { value: string; updatedAt: string };
/** A secret import of the scoped environment. Values only: v4 returns no update time for imported secrets. */
export type FakeImport = { environment: string; secretPath: string; secrets: Record<string, string> };

type FakeOptions = {
  identity: { clientId: string; clientSecret: string };
  project: { id: string; environment: string; secretPath: string };
  secrets: Record<string, FakeSecret>;
  imports?: readonly FakeImport[];
  render: { apiKey: string; serviceId: string; env: Record<string, string>; pageSize: number };
};

type Reply = (status: number, body?: unknown) => void;
type State = { options: FakeOptions; renderEnv: Map<string, string> };

const token = "fake-infisical-access-token";
const loginPath = "/infisical/v1/auth/universal-auth/login";
const secretsPath = "/infisical/v4/secrets";
const loginSchema = z.object({ clientId: z.string(), clientSecret: z.string() });
const updateSchema = z.object({ value: z.string() });

async function parseBody<T>(req: IncomingMessage, schema: z.ZodType<T>): Promise<T | undefined> {
  try {
    return schema.safeParse(JSON.parse(await readRequestBody(req))).data;
  } catch {
    // A body that is not JSON gets the same 400 as one with the wrong shape.
    return undefined;
  }
}

async function login({ options }: State, req: IncomingMessage, reply: Reply) {
  const body = await parseBody(req, loginSchema);
  const valid =
    body?.clientId === options.identity.clientId && body.clientSecret === options.identity.clientSecret;
  reply(valid ? 200 : 401, valid ? { accessToken: token, expiresIn: 600, tokenType: "Bearer" } : undefined);
}

function listSecrets({ options }: State, req: IncomingMessage, url: URL, reply: Reply) {
  if (req.headers.authorization !== `Bearer ${token}`) return reply(401);
  const { id, environment, secretPath } = options.project;
  const query = url.searchParams;
  const scoped =
    query.get("projectId") === id &&
    query.get("environment") === environment &&
    query.get("secretPath") === secretPath;
  if (!scoped) return reply(403);
  // Fields follow the 200 schema of Infisical's v4 list secrets reference.
  const secrets = Object.entries(options.secrets).map(([secretKey, secret], index) => ({
    id: `fake-secret-${index + 1}`,
    _id: `fake-secret-${index + 1}`,
    workspace: id,
    environment,
    version: 1,
    type: "shared",
    secretKey,
    secretValue: secret.value,
    secretComment: "",
    secretValueHidden: false,
    createdAt: secret.updatedAt,
    updatedAt: secret.updatedAt,
  }));
  return reply(200, {
    secrets,
    imports: (options.imports ?? []).map((entry, index) => importBody(id, entry, index)),
  });
}

function importBody(projectId: string, entry: FakeImport, index: number) {
  return {
    secretPath: entry.secretPath,
    environment: entry.environment,
    folderId: `fake-folder-${index + 1}`,
    secrets: Object.entries(entry.secrets).map(([secretKey, secretValue], position) => ({
      id: `fake-import-${index + 1}-${position + 1}`,
      _id: `fake-import-${index + 1}-${position + 1}`,
      workspace: projectId,
      environment: entry.environment,
      version: 1,
      type: "shared",
      secretKey,
      secretValue,
      secretComment: "",
      secretValueHidden: false,
    })),
  };
}

function listRenderEnv({ options, renderEnv }: State, url: URL, reply: Reply) {
  const keys = [...renderEnv.keys()].sort((a, b) => a.localeCompare(b));
  const start = keys.indexOf(url.searchParams.get("cursor") ?? "") + 1;
  const page = keys.slice(start, start + options.render.pageSize);
  reply(
    200,
    page.map((key) => ({ envVar: { key, value: renderEnv.get(key) }, cursor: key })),
  );
}

async function updateRenderEnv({ renderEnv }: State, req: IncomingMessage, key: string, reply: Reply) {
  const body = await parseBody(req, updateSchema);
  if (body === undefined) return reply(400);
  renderEnv.set(key, body.value);
  return reply(200, { key, value: body.value });
}

function routeRender(state: State, req: IncomingMessage, url: URL, reply: Reply) {
  const base = `/render/services/${state.options.render.serviceId}/env-vars`;
  if (req.headers.authorization !== `Bearer ${state.options.render.apiKey}`) return reply(401);
  if (req.method === "GET" && url.pathname === base) return listRenderEnv(state, url, reply);
  const key = url.pathname.startsWith(`${base}/`) ? decodeURIComponent(url.pathname.slice(base.length + 1)) : "";
  if (req.method !== "PUT" || key === "") return reply(404);
  return updateRenderEnv(state, req, key, reply);
}

async function route(state: State, req: IncomingMessage, url: URL, reply: Reply) {
  if (req.method === "POST" && url.pathname === loginPath) return login(state, req, reply);
  if (req.method === "GET" && url.pathname === secretsPath) return listSecrets(state, req, url, reply);
  if (url.pathname.startsWith("/render/")) return routeRender(state, req, url, reply);
  return reply(404);
}

/**
 * Stands in for Infisical's universal-auth login and v4 secret listing, and Render's service
 * env-var list and update endpoints. Requests are recorded by method, path and status only.
 */
export function createFakeSecretProviders(options: FakeOptions) {
  const harness = createLocalHttpServerHarness();
  const requests: { method: string; path: string; status: number }[] = [];
  const state: State = { options, renderEnv: new Map(Object.entries(options.render.env)) };
  return {
    requests,
    renderEnv: state.renderEnv,
    start: () =>
      harness.start((req, res) => {
        const url = new URL(req.url ?? "/", "http://fake.invalid");
        const reply: Reply = (status, body) => {
          requests.push({ method: req.method ?? "", path: url.pathname, status });
          res.writeHead(status, { "content-type": "application/json" });
          res.end(body === undefined ? "" : JSON.stringify(body));
        };
        void route(state, req, url, reply);
      }),
    close: () => harness.close(),
  };
}
