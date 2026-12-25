import { contract } from "@acme/api-contract";
import { defaultProductSettings } from "@acme/config";
import { expect, onTestFinished, test } from "vitest";
import { createApi, type ApiOptions } from "./index.ts";
import { createMemoryPublicSettingsStore, type PublicSettingsStore } from "./public-settings-store.ts";

function countingApi(options: ApiOptions = {}) {
  const inner = createMemoryPublicSettingsStore(defaultProductSettings);
  const calls = { reads: 0 };
  const store: PublicSettingsStore = {
    read: () => {
      calls.reads += 1;
      return inner.read();
    },
    deliver: (envelope) => inner.deliver(envelope),
  };
  const api = createApi(undefined, { ...options, publicSettingsStore: store });
  onTestFinished(() => api.close());
  return { api, calls };
}

const procedures = Object.keys(contract.workspace);

test("names the five workspace procedures the web client calls", () => {
  expect(procedures).toEqual(["bootstrap", "theme", "content", "features", "localization"]);
});

test.each(procedures)("refuses TRACE, PUT, DELETE, POST, PATCH and HEAD on /rpc/workspace/%s", async (name) => {
  const { api, calls } = countingApi();
  for (const method of ["TRACE", "PUT", "DELETE", "POST", "PATCH", "HEAD"] as const) {
    const response = await api.inject({ method, url: `/rpc/workspace/${name}` });
    expect({ method, status: response.statusCode, allow: response.headers["allow"] }).toEqual({
      method,
      status: 405,
      allow: "GET",
    });
    expect(response.payload).toBe("");
    expect(response.headers["cache-control"]).toBe("no-store");
  }
  expect(calls.reads).toBe(0);
});

test("refuses OPTIONS without an Origin, while CORS preflight still answers 204", async () => {
  const origin = "http://allowed.example";
  const { api, calls } = countingApi({ workspaceOrigin: origin });
  const plain = await api.inject({ method: "OPTIONS", url: "/rpc/workspace/bootstrap" });
  expect(plain.statusCode).toBe(405);
  expect(plain.headers["allow"]).toBe("GET");
  const preflight = await api.inject({ method: "OPTIONS", url: "/rpc/workspace/bootstrap", headers: { origin } });
  expect(preflight.statusCode).toBe(204);
  expect(calls.reads).toBe(0);
});

test("refuses a disallowed method even with a query string", async () => {
  const { api, calls } = countingApi();
  const response = await api.inject({ method: "DELETE", url: "/rpc/workspace/theme?x=1" });
  expect(response.statusCode).toBe(405);
  expect(response.headers["allow"]).toBe("GET");
  expect(calls.reads).toBe(0);
});

test("still answers GET on every workspace procedure", async () => {
  const { api, calls } = countingApi();
  for (const name of procedures) {
    const response = await api.inject({ method: "GET", url: `/rpc/workspace/${name}` });
    expect({ name, status: response.statusCode }).toEqual({ name, status: 200 });
  }
  expect(calls.reads).toBe(5);
  const bootstrap = await api.inject({ method: "GET", url: "/rpc/workspace/bootstrap" });
  expect(JSON.parse(bootstrap.payload)).toMatchObject({ json: { appName: defaultProductSettings.appName } });
});
