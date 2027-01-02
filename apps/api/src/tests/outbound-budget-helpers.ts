import { createSign, generateKeyPairSync } from "node:crypto";
import { request } from "node:http";
import { createServer } from "node:net";
import type { createLocalHttpServerHarness } from "../../../../tests/fakes/local-http-server.ts";
import { readRequestBody } from "../../../../tests/fakes/local-http-server.ts";

export const workspaceOrigin = "http://workspace.example.test";
export const issuer = "https://clerk.example.test";
export const clerkKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });

export function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === "object" && address !== null ? address.port : 0));
    });
  });
}

export function callHttp(
  port: number,
  method: "GET" | "POST",
  path: string,
  { headers = {}, body = "" }: { headers?: Record<string, string>; body?: string } = {},
) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method, headers, timeout: 5_000 }, (res) => {
      let body = "";
      res.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

export function signedBudgetToken(extra: Record<string, unknown> = {}): string {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const nowSeconds = Math.floor(Date.now() / 1_000);
  const claims = {
    iss: issuer,
    azp: workspaceOrigin,
    sid: "sess_budget",
    sub: "user_budget",
    iat: nowSeconds - 5,
    ...extra,
  };
  // Clerk marks session tokens with this header category; @clerk/backend 3.41 rejects a token without it.
  const header = { alg: "RS256", typ: "JWT", cat: "cl_B7d4PD111AAA" };
  const unsigned = `${part(header)}.${part({ ...claims, nbf: nowSeconds - 5, exp: nowSeconds + 300 })}`;
  return `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(clerkKeys.privateKey).toString("base64url")}`;
}

/** A Clerk Backend API whose first session lookup fails with 503 or answers late, and that records what is minted. */
export async function startFakeClerkApi(
  clerkApi: ReturnType<typeof createLocalHttpServerHarness>,
  firstLookup: "unavailable" | "slow",
  mintedJwt = "minted.workspace.session",
) {
  const calls: string[] = [];
  const minted: unknown[] = [];
  const base = await clerkApi.start((req, res) => {
    calls.push(`${req.method ?? ""} ${req.url ?? ""}`);
    void readRequestBody(req).then(async (body) => {
      if (req.method === "POST") minted.push(JSON.parse(body));
      const first = req.method === "GET" && calls.filter((call) => call.startsWith("GET")).length === 1;
      if (first && firstLookup === "slow") await new Promise((resolve) => setTimeout(resolve, 400));
      res.writeHead(first && firstLookup === "unavailable" ? 503 : 200, { "content-type": "application/json" });
      res.end(
        JSON.stringify(req.method === "POST" ? { jwt: mintedJwt } : { status: "active", user_id: "user_budget" }),
      );
      return undefined;
    });
  });
  return { base, calls, minted };
}
