export type FakeFetchResponder = (input: RequestInfo | URL, init?: RequestInit) => Response | Promise<Response>;

export function createFetchHarness() {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  let responder: FakeFetchResponder = () => new Response("unconfigured fake fetch", { status: 500 });

  const stub: typeof fetch = (input, init) => {
    calls += 1;
    return Promise.resolve(responder(input, init));
  };

  return {
    install() {
      globalThis.fetch = stub;
    },
    restore() {
      globalThis.fetch = originalFetch;
    },
    respondWith(next: FakeFetchResponder) {
      responder = next;
    },
    reset() {
      calls = 0;
      responder = () => new Response("unconfigured fake fetch", { status: 500 });
    },
    get callCount() {
      return calls;
    },
  };
}
