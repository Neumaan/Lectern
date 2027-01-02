export type DodoAnswer = { status: number; body: object; headers?: Record<string, string>; rawBody?: Uint8Array };

/** Dodo's documented error shape. */
export const refuse = (status: number, code: string, message = code): DodoAnswer => ({
  status,
  body: { code, message },
});

type KeptRequest = { request: string; startedAt: number; answer?: DodoAnswer };

const keyLifetimeMs = 24 * 3_600_000;
/** After these the key is unused, so the next request with it runs. */
const unkeptStatuses = new Set([429, 503]);

function repeat(first: KeptRequest, request: string): DodoAnswer {
  if (first.request !== request) return refuse(422, "IDEMPOTENCY_KEY_REUSED");
  if (first.answer === undefined) return refuse(409, "IDEMPOTENCY_KEY_IN_PROGRESS");
  return { ...first.answer, headers: { "idempotent-replayed": "true" } };
}

/**
 * Runs each keyed change once and repeats its first answer for 24 hours.
 * Source: https://docs.dodopayments.com/api-reference/idempotency.md
 */
export function createIdempotencyKeys(now: () => number) {
  const kept = new Map<string, KeptRequest>();
  return async function runOnce(
    key: string | undefined,
    request: string,
    run: () => Promise<DodoAnswer>,
  ): Promise<DodoAnswer> {
    if (key === undefined) return run();
    if (!/^[\x20-\x7E]{1,255}$/u.test(key)) return refuse(400, "INVALID_REQUEST_PARAMETERS");
    const first = kept.get(key);
    if (first !== undefined && now() - first.startedAt < keyLifetimeMs) return repeat(first, request);
    const started: KeptRequest = { request, startedAt: now() };
    kept.set(key, started);
    const answer = await run();
    if (unkeptStatuses.has(answer.status)) kept.delete(key);
    else started.answer = answer;
    return answer;
  };
}
