import { configHistoryResponseSchema, configPublishRequestSchema } from "@acme/api-contract";
import { workspaceSessionCookie } from "@acme/auth";
import {
  ADMIN_CONFIG_PATH,
  CONFIG_HISTORY_PATH,
  CONFIG_INTERNAL_PREFIX,
  defaultPublicContent,
} from "@acme/config";
import { localStack as local } from "@acme/local-stack";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { secondFactorCodes } from "../../../tests/fakes/clerk-second-factor.ts";
import {
  createStaffReverificationFixture,
  staffReverificationSessionId,
} from "../../../tests/fakes/clerk-staff-reverify.ts";
import { staffSessionToken, workspaceOrigin } from "../../../tests/playwright/workspace.ts";
import { test } from "../tests/sign-in-e2e-helpers.ts";
import { makeSessionState } from "../tests/server-helpers.ts";

const consolePath = `${workspaceOrigin}${ADMIN_CONFIG_PATH}`;
const historyPath = `http://${local.host}:${local.ports.api}${CONFIG_HISTORY_PATH}`;
const publishPath = `${workspaceOrigin}${CONFIG_INTERNAL_PREFIX}/publish`;

function observePublishKeys(page: Page) {
  const keys: string[] = [];
  page.on("request", (sent) => {
    if (sent.url() === publishPath) {
      keys.push(configPublishRequestSchema.parse(sent.postDataJSON()).idempotencyKey);
    }
  });
  return keys;
}

async function readHistory(request: APIRequestContext) {
  const headers = { authorization: `Bearer ${staffSessionToken()}` };
  return configHistoryResponseSchema.parse(await (await request.get(historyPath, { headers })).json());
}

test.use({
  storageState: makeSessionState(
    createStaffReverificationFixture(workspaceOrigin).session.workspaceToken,
    local.workspaceHost,
  ),
});

async function reviewAndPublish(page: Page, reason: string) {
  const publishButton = page.getByRole("button", { name: "Publish version" });
  await page.locator("#staff-publish-reason").fill(reason);
  await expect(publishButton).toBeDisabled();
  await page.getByRole("button", { name: "Review changes" }).click();
  await expect(publishButton).toBeEnabled();
  await publishButton.click();
}

test("a staff member re-verifies an authenticator code and publishes the retained action once", async ({
  page,
  frontendApi,
  request,
  context,
}) => {
  frontendApi.resumeStaffReverification();
  const before = await readHistory(request);
  const idempotencyKeys = observePublishKeys(page);
  await page.goto(consolePath);
  const reason = "Confirm staff settings with a fresh second factor";
  await reviewAndPublish(page, reason);

  const copy = defaultPublicContent.signIn;
  const authenticator = page.getByLabel(copy.authenticatorCodeLabel);
  await authenticator.fill("000000");
  await authenticator.press("Enter");
  await expect(page.getByText(copy.authenticatorIncorrectBody)).toBeVisible();
  expect(idempotencyKeys).toHaveLength(1);
  await authenticator.fill(secondFactorCodes.authenticator);
  await authenticator.press("Enter");

  const publishedVersion = before.activeVersion + 1;
  await expect(page.getByText(`Published version v${publishedVersion}.`)).toBeVisible();
  expect(idempotencyKeys).toEqual([idempotencyKeys[0], idempotencyKeys[0]]);
  expect(
    frontendApi.calls.filter((path) => path.endsWith(`/sessions/${staffReverificationSessionId}/tokens`)),
  ).toHaveLength(1);
  const after = await readHistory(request);
  expect(after.audit.filter((entry) => entry.reason === reason).map((entry) => entry.resultingVersion)).toEqual([
    publishedVersion,
  ]);
  const cookies = await context.cookies(workspaceOrigin);
  expect(cookies.filter(({ name }) => name.startsWith("__session")).map(({ name }) => name)).toEqual([]);
  expect(cookies.find(({ name }) => name === workspaceSessionCookie)?.httpOnly).toBe(true);
});
