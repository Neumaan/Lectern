import { expect, test } from "vitest";
import { destination, recoverOrder, type ChoiceGuard } from "./remembered-choices-billing.ts";

const baseGuard: ChoiceGuard = {
  apiOrigin: "http://127.0.0.1:3999",
  limits: { checkDeadlineMs: 2_000, exchangeDeadlineMs: 2_000, maxRequestBytes: 4096 },
  logger: { warn: () => {} },
};

test("destination returns workspace without calling billing when no choice requires access", async () => {
  const target = await destination(baseGuard, new Request("https://app.example.test/onboarding/choose"), {});
  expect(target).toBe("/app");
});

test("recoverOrder refuses unauthenticated and malformed order IDs before calling billing", async () => {
  const unauth = await recoverOrder(
    baseGuard,
    new Request("https://app.example.test/onboarding/choose"),
    "not-a-uuid",
  );
  expect(unauth instanceof Response && unauth.status).toBe(401);
  const badId = await recoverOrder(
    baseGuard,
    new Request("https://app.example.test/onboarding/choose", { headers: { cookie: "lectern_session=tok" } }),
    "not-a-uuid",
  );
  expect(badId instanceof Response && badId.status).toBe(400);
});
