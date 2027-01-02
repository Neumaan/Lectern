import { FIELD_ISSUE_MESSAGE, unfinishedBriefContract } from "@acme/api-contract";
import type { Principal } from "@acme/auth";
import { readSubscriptionState } from "@acme/billing";
import { billingCatalogFor, onboardingPolicyFor } from "@acme/config";
import {
  getCreationGuidance,
  getUnfinishedBrief,
  saveCreationGuidance,
  saveUnfinishedBrief,
  type Database,
} from "@acme/db";
import { ForbiddenFailure, ValidationFailure } from "@acme/errors";
import { implement } from "@orpc/server";
import type { ApiRequestContext } from "./error-handler.ts";
import type { PublicSettingsStore } from "./public-settings-store.ts";

type BriefContext = ApiRequestContext & { principal: Principal };
type BriefRouterDeps = { database: Database; settingsStore: PublicSettingsStore; now: () => Date };

async function saveBrief(
  deps: BriefRouterDeps,
  principal: Principal,
  input: { text: string; expectedVersion: number | null },
) {
  const { settings } = await deps.settingsStore.read();
  const { briefMaxLength: maxLength, briefLifetimeMs: lifetimeMs } = onboardingPolicyFor(settings);
  if (input.text.length > maxLength) {
    throw new ValidationFailure({
      code: "VALIDATION_ERROR",
      fields: ["text"],
      issues: [
        {
          path: "text",
          message: FIELD_ISSUE_MESSAGE,
          code: "too_long",
          limit: maxLength,
        },
      ],
    });
  }
  return deps.database.withTenant(principal.tenantId, async (tx) => {
    const current = deps.now();
    const { paidAccess } = await readSubscriptionState(tx, {
      now: current,
      graceDays: billingCatalogFor(settings).graceDays ?? 0,
    });
    if (!paidAccess) throw new ForbiddenFailure({ code: "FORBIDDEN", reason: "paid_access_required" });
    return saveUnfinishedBrief(tx, principal.userId, { ...input, now: current, lifetimeMs, maxLength });
  });
}

export function createUnfinishedBriefRouter({
  database,
  settingsStore,
  now = () => new Date(),
}: {
  database: Database;
  settingsStore: PublicSettingsStore;
  now?: () => Date;
}) {
  const os = implement(unfinishedBriefContract).$context<BriefContext>();
  const deps: BriefRouterDeps = { database, settingsStore, now };
  return os.router({
    get: os.get.handler(async ({ context: { principal } }) => {
      const { settings } = await settingsStore.read();
      const policy = onboardingPolicyFor(settings);
      return database.withTenant(principal.tenantId, async (tx) => ({
        brief: await getUnfinishedBrief(tx, principal.userId, now()),
        guidanceDismissed: await getCreationGuidance(tx, principal.userId),
        policy,
      }));
    }),
    save: os.save.handler(({ input, context: { principal } }) => saveBrief(deps, principal, input)),
    guidance: os.guidance.handler(async ({ input, context: { principal } }) => {
      await database.withTenant(principal.tenantId, (tx) =>
        saveCreationGuidance(tx, principal.userId, input.dismissed),
      );
      return input;
    }),
  });
}
