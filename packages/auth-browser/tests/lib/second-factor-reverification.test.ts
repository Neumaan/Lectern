// @vitest-environment jsdom
// The provider's browser client only sends requests where it finds a DOM.
import { afterEach, expect, test } from "vitest";
import * as fake from "../../../../tests/fakes/clerk-frontend-api.ts";
import { secondFactorCodes } from "../../../../tests/fakes/clerk-second-factor.ts";
import {
  staffReverificationProof,
  staffReverificationSessionId,
} from "../../../../tests/fakes/clerk-staff-reverify.ts";
import { createFetchHarness } from "../../../../tests/fakes/fetch-harness.ts";
import { clearLeftoverTimers } from "../../../../tests/fakes/leftover-timers.ts";
import { createClerkSecondFactorReverification } from "../../index.ts";

const publishableKey = `pk_test_${btoa("clerk.lectern.test$")}`;
const fetchHarness = createFetchHarness();
clearLeftoverTimers();

afterEach(() => {
  fetchHarness.reset();
  fetchHarness.restore();
});

function serveFrontendApi() {
  const api = fake.createClerkFrontendApi(window.location.origin);
  fetchHarness.respondWith((input, init) => api.respond(new Request(input, init)));
  fetchHarness.install();
  return api;
}

test("reverifies the selected staff session with an authenticator code and returns a fresh proof", async () => {
  const api = serveFrontendApi();
  api.resumeStaffReverification();
  const reverify = createClerkSecondFactorReverification(publishableKey, { deadlineMs: 4000 });
  expect(await reverify("000000")).toEqual({ kind: "incorrect" });
  expect(await reverify(secondFactorCodes.authenticator)).toEqual({
    kind: "verified",
    token: staffReverificationProof(window.location.origin, true),
  });
  const session = `POST /v1/client/sessions/${staffReverificationSessionId}`;
  expect(api.calls.filter((call) => call.startsWith(session))).toEqual([
    `${session}/verify`,
    `${session}/verify/attempt_second_factor`,
    `${session}/verify`,
    `${session}/verify/attempt_second_factor`,
    `${session}/tokens`,
  ]);
  expect(api.calls.filter((call) => call === "GET /v1/client")).toHaveLength(1);
}, 30_000);

test("reports the provider as unavailable without a signed-in session to reverify", async () => {
  const api = serveFrontendApi();
  const reverify = createClerkSecondFactorReverification(publishableKey, { deadlineMs: 4000 });
  expect(await reverify(secondFactorCodes.authenticator)).toEqual({ kind: "unavailable" });
  expect(api.calls.filter((call) => call.includes("/sessions/"))).toEqual([]);
}, 30_000);

test("reports the provider as unavailable when its client cannot load", async () => {
  fetchHarness.respondWith(() => new Response("down", { status: 503 }));
  fetchHarness.install();
  const reverify = createClerkSecondFactorReverification(publishableKey, { deadlineMs: 4000 });
  expect(await reverify(secondFactorCodes.authenticator)).toEqual({ kind: "unavailable" });
}, 30_000);
