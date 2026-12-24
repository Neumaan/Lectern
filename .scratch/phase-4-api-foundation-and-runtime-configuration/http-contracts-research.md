# Phase 4 research for HTTP contracts, webhooks, and SSE

## Fastify v5 raw webhook bodies

- **Encapsulated raw-bytes parser.** Register `addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) => done(null, body))` inside a scoped `fastify.register(...)` plugin. Fastify encapsulates content-type parsers by plugin scope, so parent and sibling routes (including oRPC handlers) keep Fastify's default JSON parser. [Fastify ContentTypeParser](https://fastify.dev/docs/latest/Reference/ContentTypeParser/) · [Fastify Encapsulation](https://fastify.dev/docs/latest/Reference/Encapsulation/)
- **Stream bounds via `parseAs: "buffer"`.** Delegating stream consumption to Fastify with `parseAs: "buffer"` automatically checks `Content-Length` (`FST_ERR_CTP_INVALID_CONTENT_LENGTH`) and enforces `bodyLimit` (default `1048576` bytes / 1 MiB, throwing `FST_ERR_CTP_BODY_TOO_LARGE` before invoking the parser). [Fastify ContentTypeParser](https://fastify.dev/docs/latest/Reference/ContentTypeParser/) · [Fastify Server](https://fastify.dev/docs/latest/Reference/Server/)
- **Verify raw bytes before parsing JSON.** Never compute HMAC over `JSON.stringify(request.body)` after default JSON parsing: key order, whitespace, numeric formatting, and escaping alter bytes. Compute `createHmac("sha256", secret).update(rawBuffer).digest()` on the exact `Buffer`, verify the signature, and only then run `JSON.parse(rawBuffer.toString("utf8"))`.
- **Constant-time comparison.** `crypto.timingSafeEqual(expected, received)` throws `ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH` if the two buffers differ in length. Decode hex/base64 signatures strictly and check `expected.length === received.length` before calling `timingSafeEqual`. [Node.js crypto.timingSafeEqual](https://nodejs.org/api/crypto.html#cryptotimingsafeequala-b)

## Fastify v5 Server-Sent Events (SSE)

- **Take over the socket with `reply.hijack()`.** Call `reply.hijack()` before writing to `reply.raw` (`http.ServerResponse`) so Fastify skips automatic serialization, `reply.send()`, and `onSend` hooks (`reply.sent = true` is deprecated in v5; `onResponse` still runs on completion). [Fastify Reply](https://fastify.dev/docs/latest/Reference/Reply/)
- **Flush headers immediately.** Node's `http.ServerResponse` buffers headers until the first `write()` or `flushHeaders()`. After `reply.raw.writeHead(200, ...)`, either write an initial event/comment (`: connected\n\n`) or call `reply.raw.flushHeaders()` so `EventSource.onopen` fires even when a reconnect replay has zero missed events. [Node.js HTTP ServerResponse](https://nodejs.org/api/http.html)
- **Caching and HTTP/2 headers.** Use `cache-control: no-store` to forbid any private or shared cache from storing the stream (`no-cache` permits storage subject to revalidation). Include `x-accel-buffering: no` for buffering reverse proxies, and avoid sending `connection: keep-alive` over HTTP/2 because RFC 9113 prohibits connection-specific headers and treats such responses as malformed. [RFC 9111 §5.2.2](https://httpwg.org/specs/rfc9111.html) · [RFC 9113 §8.2.2](https://httpwg.org/specs/rfc9113.html)
- **WHATWG framing and `Last-Event-ID`.** Emit UTF-8 `text/event-stream` lines (`id:`, `event:`, `data:`, optional `retry:`) terminated by `\n\n`; multi-line `data:` values must split lines or serialize to single-line JSON because consecutive `data:` lines join with `\n`. Reject or strip U+0000 NULL, CR, and LF from `id:` values (clients ignore `id:` with NULL and forbid CR/LF/NULL in `Last-Event-ID`). Returning HTTP `204 No Content` instructs `EventSource` to stop automatic reconnection. [WHATWG SSE](https://html.spec.whatwg.org/multipage/server-sent-events.html) · [Node.js EventSource](https://nodejs.org/api/eventsource.html)
- **Disconnect cleanup and backpressure.** Unsubscribe listeners and clear timers on `request.raw.once("close", ...)` / `reply.raw.once("close", ...)`, guard writes with `!reply.raw.writableEnded`, and respect `reply.raw.write()` returning `false` (pause/wait for `'drain'`) under slow consumers. [Node.js HTTP](https://nodejs.org/api/http.html)

## oRPC v1 (`@orpc/openapi` + `@orpc/zod/zod4`) OpenAPI generation

- **v1 API surface (repo pins `1.17.4`).** Use `new OpenAPIGenerator({ schemaConverters: [new ZodToJsonSchemaConverter()] })` from `@orpc/openapi` and `@orpc/zod/zod4`. (oRPC v2 docs show breaking renames: `converters`, `errorResponseBodySchema`, `@orpc/zod`, and `meta(openapi(...))` instead of `.route()` / `oo.spec` / `commonSchemas`.) [oRPC OpenAPI Specification](https://orpc.dev/docs/openapi/openapi-specification)
- **Inputs and request headers.** In default `compact` mode, `.route({ method, path })` merges path params with query (`GET`) or body (`POST`/`PUT`/`PATCH`/`DELETE`), and fails generation if path params are not required keys of an object schema. Use `inputStructure: "detailed"` in `.route(...)` to model `params`, `query`, `headers`, and `body` separately. [oRPC Routing](https://orpc.dev/docs/openapi/routing) · [oRPC Input/Output Structure](https://orpc.dev/docs/openapi/input-output-structure)
- **Statuses, errors, and auth.** Default success status is `200` (`successStatus` in `.route(...)`, 200–399; or `outputStructure: "detailed"` with literal `status` union branches). Typed `.errors(...)` emits per-status `oneOf` payloads; align them with custom Fastify/oRPC error shapes using `customErrorResponseBodySchema` + `commonSchemas` in `generator.generate(...)` and `customErrorResponseBodyEncoder` on `OpenAPIHandler`. Declare `components.securitySchemes` and root `security` in `generator.generate(...)`, overriding per route via `.route({ spec })` or `oo.spec(...)`. [oRPC Error Handling](https://orpc.dev/docs/error-handling) · [oRPC OpenAPI Specification](https://orpc.dev/docs/openapi/openapi-specification)
- **Coexistence limits with raw Fastify routes.**
  - `OpenAPIGenerator` only inspects oRPC contracts/routers; raw Fastify routes (webhooks, manual SSE, `/healthz`) are omitted unless merged manually into `baseDoc.paths` or OpenAPI 3.1 top-level `webhooks`. [OpenAPI 3.1.0](https://spec.openapis.org/oas/v3.1.0.html)
  - `@orpc/openapi@1.17.4` hardcodes `openapi: "3.1.1"` in generated output regardless of `baseDoc`.
  - `@orpc/standard-server-fastify` reads `request.body` when defined and falls back to `request.raw` only if `request.body === undefined`; a root-level raw-buffer parser breaks oRPC JSON procedures, and a root-level `addContentTypeParser("*", ...)` returning `undefined` conflicts with route-scoped raw parsers unless isolated via `fastify.register(...)`. [oRPC Fastify Adapter](https://orpc.dev/docs/adapters/fastify)

## Schemathesis CLI and oasdiff CLI

- **Schemathesis against a running Fastify server.** Schemathesis supports OpenAPI 3.1 natively (no experimental flag required). Invoke against a built local OpenAPI file and running server:

```bash
schemathesis run packages/api-contract/dist/openapi-internal.json \
  --url http://127.0.0.1:3000 \
  --phases=examples,coverage,fuzzing \
  --checks=not_a_server_error,status_code_conformance,content_type_conformance,response_headers_conformance,response_schema_conformance \
  --header "Authorization: Bearer <token>" \
  --wait-for-schema 10 \
  --max-examples 50 \
  --request-timeout 5 \
  --report junit --junit-xml report.xml
```

  Use `--exclude-path-regex` (e.g. `^/internal/`) to exclude profile-gated routes, `--output-sanitize false` only for local reproduction debugging, and `[operations] max-stream-events` (default `20`) in `schemathesis.toml` if validating `text/event-stream` routes. [Schemathesis CLI Reference](https://schemathesis.readthedocs.io/en/stable/reference/cli/) · [Schemathesis Docs](https://schemathesis.readthedocs.io/en/stable/)
- **oasdiff breaking-change checks.** `oasdiff` supports OpenAPI 3.1 via `oasdiff/kin-openapi` (advanced JSON Schema 2020-12 keywords like `$dynamicRef`/`$dynamicAnchor` and `components.pathItems` have documented parser limits). Compare a baseline and revision:

```bash
oasdiff breaking .scratch/phase-4-api-foundation-and-runtime-configuration/openapi-phase-4-baseline.json \
  packages/api-contract/dist/openapi-internal.json \
  --fail-on ERR \
  --format text
```

  Use `--fail-on WARN` to also fail on potential breaking changes, `--format json|yaml|markdown|githubactions` for machine/CI reports, `--warn-ignore` for suppressed warnings, `--stability-level` (default `beta`), or `--config .oasdiff.yaml` for shared settings. [oasdiff](https://github.com/oasdiff/oasdiff) · [oasdiff Breaking Changes](https://github.com/oasdiff/oasdiff/blob/main/docs/BREAKING-CHANGES.md)
