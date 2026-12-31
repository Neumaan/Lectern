/** Only the configured origin can initiate a check. The workspace handles its own cookie. */
export async function sessionStatus(origin: string | undefined, request: Request, check: () => Promise<boolean>) {
  if (!origin || request.headers.get("origin") !== origin) return new Response(null, { status: 403 });
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { allow: "GET" } });
  return Response.json(await check(), {
    headers: { "access-control-allow-origin": origin, "access-control-allow-credentials": "true", vary: "Origin" },
  });
}
