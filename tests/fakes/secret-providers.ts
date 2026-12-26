/// <reference types="node" />
import type { IncomingMessage } from "node:http";
import { z } from "zod";
import { createLocalHttpServerHarness, readRequestBody } from "./local-http-server.ts";

const loginSchema = z.object({ clientId: z.string(), clientSecret: z.string() });
const updateSchema = z.object({ value: z.string() });
const parseBody = async <T>(req: IncomingMessage, schema: z.ZodType<T>) => {
  try {
    return schema.safeParse(JSON.parse(await readRequestBody(req))).data;
  } catch {
    return undefined;
  }
};

export type FakeSecret = { value: string; updatedAt: string };

type FakeOptions = {
  identity: { clientId: string; clientSecret: string };
  project: { id: string; environment: string; secretPath: string };
  secrets: Record<string, FakeSecret>;
  render: { apiKey: string; serviceId: string; env: Record<string, string>; pageSize: number };
};

type Reply = (status: number, body?: unknown) => void;

/**
 * Stands in for Infisical's universal-auth login and raw secret listing, and Render's service
 * env-var list and update endpoints. Requests are recorded by method, path and status only.
 */
export function createFakeSecretProviders(options: FakeOptions) {
  const harness = createLocalHttpServerHarness();
  const token = "fake-infisical-access-token";
  const requests: { method: string; path: string; status: number }[] = [];
  const renderEnv = new Map(Object.entries(options.render.env));

  async function infisical(req: IncomingMessage, url: URL, reply: Reply) {
    if (req.method === "POST" && url.pathname === "/infisical/v1/auth/universal-auth/login") {
      const body = await parseBody(req, loginSchema);
      const valid =
        body?.clientId === options.identity.clientId && body.clientSecret === options.identity.clientSecret;
      return valid ? reply(200, { accessToken: token, expiresIn: 600, tokenType: "Bearer" }) : reply(401);
    }
    if (req.method !== "GET" || url.pathname !== "/infisical/v3/secrets/raw") return reply(404);
    if (req.headers.authorization !== `Bearer ${token}`) return reply(401);
    const { id, environment, secretPath } = options.project;
    const query = url.searchParams;
    const scoped =
      query.get("workspaceId") === id &&
      query.get("environment") === environment &&
      query.get("secretPath") === secretPath;
    if (!scoped) return reply(403);
    const secrets = Object.entries(options.secrets).map(([secretKey, secret]) => ({
      secretKey,
      secretValue: secret.value,
      updatedAt: secret.updatedAt,
      version: 1,
    }));
    return reply(200, { secrets });
  }

  async function render(req: IncomingMessage, url: URL, reply: Reply) {
    if (req.headers.authorization !== `Bearer ${options.render.apiKey}`) return reply(401);
    const base = `/render/services/${options.render.serviceId}/env-vars`;
    if (req.method === "GET" && url.pathname === base) {
      const keys = [...renderEnv.keys()].sort((a, b) => a.localeCompare(b));
      const start = keys.indexOf(url.searchParams.get("cursor") ?? "") + 1;
      const page = keys.slice(start, start + options.render.pageSize);
      return reply(
        200,
        page.map((key) => ({ envVar: { key, value: renderEnv.get(key) }, cursor: key })),
      );
    }
    const key = url.pathname.startsWith(`${base}/`) ? decodeURIComponent(url.pathname.slice(base.length + 1)) : "";
    if (req.method !== "PUT" || key === "") return reply(404);
    const body = await parseBody(req, updateSchema);
    if (body === undefined) return reply(400);
    renderEnv.set(key, body.value);
    return reply(200, { key, value: body.value });
  }

  return {
    requests,
    renderEnv,
    start: () =>
      harness.start((req, res) => {
        const url = new URL(req.url ?? "/", "http://fake.invalid");
        const reply: Reply = (status, body) => {
          requests.push({ method: req.method ?? "", path: url.pathname, status });
          res.writeHead(status, { "content-type": "application/json" });
          res.end(body === undefined ? "" : JSON.stringify(body));
        };
        void (url.pathname.startsWith("/infisical/") ? infisical(req, url, reply) : render(req, url, reply));
      }),
    close: () => harness.close(),
  };
}
