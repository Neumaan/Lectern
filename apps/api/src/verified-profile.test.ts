import { defaultProductSettings } from "@acme/config";
import { expect, onTestFinished, test } from "vitest";
import { clerkFixture } from "../../../tests/fakes/clerk.ts";
import { startDodo } from "../../../tests/fakes/dodo.ts";
import { createTwoAccountRpcApi, injectPrivateRpc } from "./tests/helpers.ts";

test("an owner without a verified address keeps a profile but cannot start a checkout", async () => {
  const origin = "https://app.example.test";
  const dodo = await startDodo();
  onTestFinished(dodo.close);
  const unverified = { email: "typed@example.test", emailVerified: false };
  const first = clerkFixture(origin, "active", "noaddress", "user_no_address", undefined, undefined, unverified);
  const second = clerkFixture(origin, "active", "hasaddress", "user_has_address");
  const { api } = await createTwoAccountRpcApi({
    origin,
    first,
    second,
    productSettings: defaultProductSettings,
    billing: dodo.billing,
  });
  const call = (procedure: string, input: object = {}) =>
    injectPrivateRpc(api, { url: `/private/rpc/${procedure}`, token: first.workspaceToken, input });
  expect((await call("account/profile/get")).json()).toMatchObject({ json: { email: null } });
  const choice = { requestKey: "0199f0c0-0000-4000-8000-000000000001", planKey: "starter", intervalMonths: 1 };
  expect((await call("billing/checkout/plan", choice)).statusCode).toBe(503);
  expect(dodo.checkout.changes).toEqual([]);
}, 30_000);
