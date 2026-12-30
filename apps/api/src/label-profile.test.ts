import Fastify from "fastify";
import { expect, onTestFinished, test } from "vitest";
import { createApi } from "./index.ts";
import { requireVisibleLabels, sendLabelProfile } from "./label-profile.ts";

const accept = "application/json; profile=labels";

test("negotiates the workspace content response without changing the RPC envelope", async () => {
  const api = createApi();
  onTestFinished(() => api.close());
  const url = "/rpc/workspace/content?data=%7B%7D";
  const plain = await api.inject(url);
  const current = await api.inject({ url, headers: { accept } });
  expect(plain.headers["content-type"]).not.toContain("profile");
  expect(plain.headers.vary).toContain("Accept");
  expect(current.headers["content-type"]).toContain(accept);
  expect(current.json()).toMatchObject({ json: { uiLabels: { close: "Close" } } });
});

test("only profile readers receive newer labels, including in pending delivery replies", async () => {
  const api = Fastify();
  onTestFinished(() => api.close());
  api.addHook("onSend", sendLabelProfile);
  const url = "/internal/config/publish";
  const uiLabels = { close: "Shut", dockPanel: "Dock panel" };
  api.post(url, (_request, reply) => reply.code(202).send({ envelope: { settings: { uiLabels } } }));
  const plain = await api.inject({ method: "POST", url });
  const current = await api.inject({ method: "POST", url, headers: { accept } });
  expect(plain.json()).toEqual({ envelope: { settings: { uiLabels: { close: "Shut" } } } });
  expect(current.json()).toEqual({ envelope: { settings: { uiLabels } } });
  expect(current.headers["content-type"]).toContain(accept);
});

test("blocks a legacy publish when the active version has overrides the editor cannot see", () => {
  const labels = { close: "Shut", dockPanel: "Dock panel" };
  expect(() => requireVisibleLabels(labels, false)).toThrow(expect.objectContaining({ fields: ["uiLabels"] }));
  expect(() => requireVisibleLabels(labels, true)).not.toThrow();
  expect(() => requireVisibleLabels({ close: "Shut" }, false)).not.toThrow();
});
