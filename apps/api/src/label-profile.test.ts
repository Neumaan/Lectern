import {
  CONFIG_BILLING_ACCEPT,
  CONFIG_HISTORY_PATH,
  CONFIG_PUBLISH_PATH,
  CONFIG_REVIEW_PATH,
  defaultPublicContent,
  LABELS_MEDIA_TYPE,
  MARKETING_MEDIA_TYPE,
} from "@acme/config";
import Fastify from "fastify";
import { expect, onTestFinished, test } from "vitest";
import { z } from "zod";
import { createApi } from "./index.ts";
import { requireVisibleBilling, requireVisibleLabels, sendLabelProfile } from "./label-profile.ts";
import { baseConfigSettings, createConfigTestHarness, staffClerk } from "./tests/config-routes-harness.ts";

const labelsRecordSchema = z.record(z.string(), z.string());
const rpcLabelsSchema = z.object({ json: z.object({ uiLabels: labelsRecordSchema }) });
const historyLabelsSchema = z.object({
  activeVersion: z.number(),
  versions: z.array(z.object({ settings: z.object({ uiLabels: labelsRecordSchema }) })),
  audit: z.array(z.unknown()),
});
const reviewLabelsSchema = z.object({
  currentSettings: z.object({ uiLabels: labelsRecordSchema }),
  candidate: z.object({ uiLabels: labelsRecordSchema }),
});

test("negotiates the workspace content response without changing the RPC envelope", async () => {
  const api = createApi();
  onTestFinished(() => api.close());
  const url = "/rpc/workspace/content?data=%7B%7D";
  const plain = await api.inject(url);
  const current = await api.inject({ url, headers: { accept: LABELS_MEDIA_TYPE } });
  const plainLabels = rpcLabelsSchema.parse(plain.json()).json.uiLabels;
  const currentLabels = rpcLabelsSchema.parse(current.json()).json.uiLabels;
  expect(plain.headers["content-type"]).not.toContain("profile");
  expect(plain.headers.vary).toContain("Accept");
  expect(plainLabels["close"]).toBe(defaultPublicContent.uiLabels.close);
  expect(plainLabels).not.toHaveProperty("siteSignIn");
  expect(current.headers["content-type"]).toContain(LABELS_MEDIA_TYPE);
  expect(current.headers.vary).toContain("Accept");
  expect(currentLabels).toMatchObject({
    close: defaultPublicContent.uiLabels.close,
    siteSignIn: defaultPublicContent.uiLabels.siteSignIn,
  });
});

test("only profile readers receive newer labels, including in pending delivery replies", async () => {
  const api = Fastify();
  onTestFinished(() => api.close());
  api.addHook("onSend", sendLabelProfile);
  const uiLabels = { close: "Shut", dockPanel: "Dock panel" };
  const marketing = { defaultBillingInterval: "annual" };
  const billing = { newSalesAllowed: false };
  api.post(CONFIG_PUBLISH_PATH, (_request, reply) =>
    reply.code(202).send({ envelope: { settings: { uiLabels, marketing, billing } } }),
  );
  const plain = await api.inject({ method: "POST", url: CONFIG_PUBLISH_PATH });
  const current = await api.inject({
    method: "POST",
    url: CONFIG_PUBLISH_PATH,
    headers: { accept: LABELS_MEDIA_TYPE },
  });
  const withMarketing = await api.inject({
    method: "POST",
    url: CONFIG_PUBLISH_PATH,
    headers: { accept: MARKETING_MEDIA_TYPE },
  });
  expect(plain.json()).toEqual({ envelope: { settings: { uiLabels: { close: "Shut" } } } });
  expect(current.json()).toEqual({ envelope: { settings: { uiLabels } } });
  expect(current.headers["content-type"]).toContain(LABELS_MEDIA_TYPE);
  expect(withMarketing.json()).toEqual({ envelope: { settings: { uiLabels, marketing } } });
  expect(withMarketing.headers["content-type"]).toContain(MARKETING_MEDIA_TYPE);
  const withBilling = await api.inject({
    method: "POST",
    url: CONFIG_PUBLISH_PATH,
    headers: { accept: CONFIG_BILLING_ACCEPT },
  });
  expect(withBilling.json()).toEqual({ envelope: { settings: { uiLabels, marketing, billing } } });
});

test("blocks a legacy publish when the active version has overrides the editor cannot see", () => {
  const labels = { close: "Shut", dockPanel: "Dock panel" };
  expect(() => requireVisibleLabels(labels, false)).toThrow(expect.objectContaining({ fields: ["uiLabels"] }));
  expect(() => requireVisibleLabels(labels, true)).not.toThrow();
  expect(() => requireVisibleLabels({ close: "Shut" }, false)).not.toThrow();
});

async function setupPublishedExtendedLabel() {
  const publisher = staffClerk("publisher");
  const h = await createConfigTestHarness(publisher);
  await h.grant(await h.signIn(publisher), "config:history", "config:publish");
  const auth = { authorization: `Bearer ${publisher.workspaceToken}` };
  const extended = { ...auth, accept: LABELS_MEDIA_TYPE };
  const created = await h.api.inject({
    method: "POST",
    url: CONFIG_PUBLISH_PATH,
    headers: extended,
    payload: {
      expectedVersion: 0,
      idempotencyKey: "k-ext-1",
      settings: { ...baseConfigSettings, uiLabels: { close: "Shut", siteSignIn: "Enter" } },
    },
  });
  expect(created.statusCode).toBe(200);
  return { h, auth, extended, created };
}

function expectProfileHeaders(
  headers: Readonly<Record<string, string | string[] | number | undefined>>,
  extended: boolean,
) {
  expect(headers["vary"]).toContain("Accept");
  if (extended) {
    expect(headers["content-type"]).toContain(LABELS_MEDIA_TYPE);
  } else {
    expect(headers["content-type"]).not.toContain("profile");
  }
}

test("negotiates published extended labels across workspace RPC, history and review", async () => {
  const { h, auth, extended, created } = await setupPublishedExtendedLabel();
  expectProfileHeaders(created.headers, true);
  expect(created.json()).toMatchObject({
    status: "delivered",
    resultingVersion: 1,
    envelope: { settings: { uiLabels: { close: "Shut", siteSignIn: "Enter" } } },
  });

  const rpcPlain = await h.api.inject("/rpc/workspace/content?data=%7B%7D");
  const rpcExt = await h.api.inject({
    url: "/rpc/workspace/content?data=%7B%7D",
    headers: { accept: LABELS_MEDIA_TYPE },
  });
  expectProfileHeaders(rpcPlain.headers, false);
  expectProfileHeaders(rpcExt.headers, true);
  expect(rpcLabelsSchema.parse(rpcPlain.json()).json.uiLabels["close"]).toBe("Shut");
  expect(rpcLabelsSchema.parse(rpcPlain.json()).json.uiLabels).not.toHaveProperty("siteSignIn");
  expect(rpcLabelsSchema.parse(rpcExt.json()).json.uiLabels).toMatchObject({ close: "Shut", siteSignIn: "Enter" });

  const historyPlain = await h.api.inject({ method: "GET", url: CONFIG_HISTORY_PATH, headers: auth });
  const historyExt = await h.api.inject({ method: "GET", url: CONFIG_HISTORY_PATH, headers: extended });
  expectProfileHeaders(historyPlain.headers, false);
  expectProfileHeaders(historyExt.headers, true);
  expect(historyLabelsSchema.parse(historyPlain.json()).versions[0]?.settings.uiLabels).toEqual({ close: "Shut" });
  expect(historyLabelsSchema.parse(historyExt.json()).versions[0]?.settings.uiLabels).toEqual({
    close: "Shut",
    siteSignIn: "Enter",
  });
}, 30_000);

test("negotiates extended labels on config review responses", async () => {
  const { h, auth, extended } = await setupPublishedExtendedLabel();
  const payload = { settings: { ...baseConfigSettings, uiLabels: { close: "Shut", siteSignIn: "Open" } } };
  const reviewPlain = await h.api.inject({ method: "POST", url: CONFIG_REVIEW_PATH, headers: auth, payload });
  const reviewExt = await h.api.inject({ method: "POST", url: CONFIG_REVIEW_PATH, headers: extended, payload });
  expectProfileHeaders(reviewPlain.headers, false);
  expectProfileHeaders(reviewExt.headers, true);
  expect(reviewLabelsSchema.parse(reviewPlain.json())).toMatchObject({
    currentSettings: { uiLabels: { close: "Shut" } },
    candidate: { uiLabels: { close: "Shut" } },
  });
  expect(reviewLabelsSchema.parse(reviewExt.json())).toMatchObject({
    currentSettings: { uiLabels: { close: "Shut", siteSignIn: "Enter" } },
    candidate: { uiLabels: { close: "Shut", siteSignIn: "Open" } },
  });
}, 30_000);

test("refuses a legacy publish overwrite when the active version overrides an extended label", async () => {
  const { h, auth, extended } = await setupPublishedExtendedLabel();
  const refused = await h.api.inject({
    method: "POST",
    url: CONFIG_PUBLISH_PATH,
    headers: auth,
    payload: {
      expectedVersion: 1,
      idempotencyKey: "k-legacy-overwrite",
      settings: { ...baseConfigSettings, uiLabels: { close: "Close" } },
    },
  });
  expect(refused.statusCode).toBe(400);
  expect(refused.json()).toMatchObject({
    code: "VALIDATION_ERROR",
    issues: [{ path: "settings.uiLabels", message: "This editor cannot display all published labels." }],
  });
  const unchanged = historyLabelsSchema.parse(
    (await h.api.inject({ method: "GET", url: CONFIG_HISTORY_PATH, headers: extended })).json(),
  );
  expect(unchanged.activeVersion).toBe(1);
  expect(unchanged.versions).toHaveLength(1);
  expect(unchanged.audit).toHaveLength(1);
  expect(unchanged.versions[0]?.settings.uiLabels).toEqual({ close: "Shut", siteSignIn: "Enter" });
}, 30_000);

test.each([undefined, LABELS_MEDIA_TYPE, MARKETING_MEDIA_TYPE])(
  "keeps billing fields out of the existing workspace response profile %s",
  async (accept) => {
    const api = createApi();
    onTestFinished(() => api.close());
    const url = "/rpc/workspace/content?data=%7B%7D";
    const legacy = await api.inject({ url, headers: accept === undefined ? {} : { accept } });
    expect(legacy.json()).not.toHaveProperty("json.navigation.billingLabel");
    expect(legacy.json()).not.toHaveProperty("json.copy.billingHeading");
  },
);

test("serves billing copy to the billing workspace profile", async () => {
  const api = createApi();
  onTestFinished(() => api.close());
  const response = await api.inject({
    url: "/rpc/workspace/content?data=%7B%7D",
    headers: { accept: CONFIG_BILLING_ACCEPT },
  });
  expect(response.headers["content-type"]).toContain(CONFIG_BILLING_ACCEPT);
  expect(response.json()).toMatchObject({
    json: { copy: { billingHeading: defaultPublicContent.copy.billingHeading } },
  });
});

test("blocks a legacy editor from dropping a published billing copy override", () => {
  const settings = { ...baseConfigSettings, copy: { billingHeading: "Published billing" } };
  expect(() => requireVisibleBilling(settings, false)).toThrow(expect.objectContaining({ fields: ["billing"] }));
  expect(() => requireVisibleBilling(settings, true)).not.toThrow();
});
